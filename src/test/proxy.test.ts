import { afterEach, describe, expect, it, vi } from "vitest";

// crypto.randomUUID 모킹
vi.stubGlobal("crypto", {
	randomUUID: () => "test-uuid-1234",
});

// Next.js server 모듈 모킹
const mockRedirect = vi.fn((url: URL, status: number) => ({
	headers: new Headers(),
	status,
	url: url.toString(),
}));
const mockNextHeaders = new Headers();
const mockCookies = new Map<string, unknown>();
const mockNext = vi.fn((_opts?: unknown) => ({
	headers: mockNextHeaders,
	cookies: {
		set: (name: string, value: unknown, options: unknown) =>
			mockCookies.set(name, { value, options }),
	},
}));

vi.mock("next/server", () => ({
	NextResponse: {
		redirect: (url: URL, status: number) => mockRedirect(url, status),
		next: (opts?: unknown) => mockNext(opts),
	},
}));

import { config, proxy } from "src/proxy";

const makeRequest = (
	pathname: string,
	search = "",
	options?: { localeCookie?: string; acceptLanguage?: string },
) => {
	const url = `https://example.com${pathname}${search}`;
	const headers = new Headers();
	if (options?.acceptLanguage) {
		headers.set("accept-language", options.acceptLanguage);
	}
	const cookies = new Map<string, string>();
	if (options?.localeCookie) {
		cookies.set("NEXT_LOCALE", options.localeCookie);
	}
	return {
		url,
		headers,
		cookies: {
			has: (key: string) => cookies.has(key),
			get: (key: string) => cookies.get(key),
		},
	} as unknown as import("next/server").NextRequest;
};

describe("proxy", () => {
	afterEach(() => {
		vi.clearAllMocks();
		mockNextHeaders.delete("Content-Security-Policy");
		mockCookies.clear();
	});

	it("config matcher가 정적 리소스를 제외한다", () => {
		expect(config.matcher[0]).toContain("(?!api|_next");
	});

	describe("locale prefix redirect", () => {
		it("/en/about → /about 308 리다이렉트", () => {
			proxy(makeRequest("/en/about"));
			expect(mockRedirect).toHaveBeenCalledWith(
				expect.objectContaining({ pathname: "/about" }),
				308,
			);
		});

		it("/ko/main → /main 308 리다이렉트", () => {
			proxy(makeRequest("/ko/main"));
			expect(mockRedirect).toHaveBeenCalledWith(
				expect.objectContaining({ pathname: "/main" }),
				308,
			);
		});

		it("/ko → / 308 리다이렉트", () => {
			proxy(makeRequest("/ko"));
			expect(mockRedirect).toHaveBeenCalledWith(expect.objectContaining({ pathname: "/" }), 308);
		});

		it("쿼리 파라미터를 유지한다", () => {
			proxy(makeRequest("/en/about", "?tab=1"));
			expect(mockRedirect).toHaveBeenCalledWith(expect.objectContaining({ search: "?tab=1" }), 308);
		});
	});

	describe("2027 정적 사이트", () => {
		it.each(["/", "/technology.html", "/news-202609-green.html"])(
			"%s 는 그대로 통과시키고 정적 화면용 CSP 를 건다",
			(pathname) => {
				const res = proxy(makeRequest(pathname)) as unknown as { headers: Headers };
				expect(mockRedirect).not.toHaveBeenCalled();
				// nonce 용 요청헤더 없이 통과
				expect(mockNext).toHaveBeenCalledWith(undefined);
				const csp = res.headers.get("Content-Security-Policy") ?? "";
				expect(csp).toContain("script-src 'self' 'unsafe-inline'");
				expect(csp).toContain("connect-src 'self' https://server.bigtablet.com");
				expect(csp).not.toContain("nonce-");
			},
		);

		it.each([
			["/about", "/about.html"],
			["/recruit", "/recruit.html"],
			["/recruit/apply", "/recruit.html"],
			["/news", "/news.html"],
			["/news/12", "/news.html"],
			["/blog", "/news.html"],
			["/contact", "/contact.html"],
		])("옛 경로 %s → %s 308 리다이렉트", (from, to) => {
			proxy(makeRequest(from));
			expect(mockRedirect).toHaveBeenCalledWith(expect.objectContaining({ pathname: to }), 308);
		});

		it("/index.html → / 308 리다이렉트", () => {
			proxy(makeRequest("/index.html"));
			expect(mockRedirect).toHaveBeenCalledWith(expect.objectContaining({ pathname: "/" }), 308);
		});

		it("하위 경로의 .html 은 정적 화면으로 보지 않는다", () => {
			proxy(makeRequest("/policies/privacy.html"));
			const opts = mockNext.mock.calls[0]?.[0] as { request: { headers: Headers } } | undefined;
			expect(opts?.request.headers.get("x-nonce")).toBeTruthy();
		});

		it("정적 화면 파일과 자산 경로(/site/, /assets/)는 matcher 에서 제외한다", () => {
			const matcher = new RegExp(`^${config.matcher[0]}$`);
			expect(matcher.test("/site/index.html")).toBe(false);
			expect(matcher.test("/assets/site/ba_station_a.mp4")).toBe(false);
			expect(matcher.test("/technology.html")).toBe(true);
			expect(matcher.test("/")).toBe(true);
		});
	});

	describe("non-locale paths", () => {
		it("/policies/privacy → NextResponse.next()", () => {
			proxy(makeRequest("/policies/privacy"));
			expect(mockNext).toHaveBeenCalled();
			expect(mockRedirect).not.toHaveBeenCalled();
		});

		it("요청헤더에 CSP를 설정해 Next가 스크립트에 nonce를 부착하게 한다", () => {
			proxy(makeRequest("/policies/privacy"));

			const opts = mockNext.mock.calls[0]?.[0] as { request: { headers: Headers } } | undefined;
			const requestCsp = opts?.request.headers.get("Content-Security-Policy");
			const nonce = opts?.request.headers.get("x-nonce");

			expect(nonce).toBeTruthy();
			expect(requestCsp).toContain(`'nonce-${nonce}'`);
			// 응답헤더 CSP와 동일 nonce 사용
			expect(mockNextHeaders.get("Content-Security-Policy")).toBe(requestCsp);
		});
	});

	describe("locale cookie", () => {
		it("쿠키가 없으면 Accept-Language 기반으로 설정한다", () => {
			proxy(makeRequest("/policies/privacy", "", { acceptLanguage: "ko-KR,ko;q=0.9" }));
			expect(mockCookies.has("NEXT_LOCALE")).toBe(true);
			expect(mockCookies.get("NEXT_LOCALE")).toMatchObject({
				value: "ko",
			});
		});

		it("쿠키가 있으면 건드리지 않는다", () => {
			proxy(makeRequest("/policies/privacy", "", { localeCookie: "ko" }));
			expect(mockCookies.has("NEXT_LOCALE")).toBe(false);
		});

		it("지원하지 않는 언어이면 기본값 en을 설정한다", () => {
			proxy(makeRequest("/policies/privacy", "", { acceptLanguage: "fr-FR,fr;q=0.9" }));
			expect(mockCookies.get("NEXT_LOCALE")).toMatchObject({
				value: "en",
			});
		});
	});
});
