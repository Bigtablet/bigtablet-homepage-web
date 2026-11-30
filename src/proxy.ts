import { type NextRequest, NextResponse } from "next/server";

const LOCALE_PREFIX_RE = /^\/(en|ko)(?=\/|$)/i;
const LOCALE_COOKIE_KEY = "NEXT_LOCALE";
const SUPPORTED_LOCALES = ["ko", "en"];
const DEFAULT_LOCALE = "en";

/* 2027 정적 사이트 — /{이름}.html 주소 (파일은 public/site/{이름}.html) */
const STATIC_PAGE_RE = /^\/([a-z0-9-]+)\.html$/;
/* 새 정적 화면으로 대체된 옛 경로 (첫 경로 조각 기준) */
const LEGACY_REDIRECTS: Record<string, string> = {
	about: "/about.html",
	blog: "/news.html",
	contact: "/contact.html",
	news: "/news.html",
	recruit: "/recruit.html",
};
/* 정적 화면 전용 CSP — 인라인 script/style 허용, 문의 접수 서버만 외부 연결 허용 */
const STATIC_SITE_CSP = [
	"default-src 'self'",
	"script-src 'self' 'unsafe-inline'",
	"style-src 'self' 'unsafe-inline'",
	"img-src 'self' data:",
	"font-src 'self'",
	"media-src 'self'",
	"connect-src 'self' https://server.bigtablet.com",
	"frame-src 'none'",
	"object-src 'none'",
	"base-uri 'self'",
	"form-action 'self'",
].join("; ");

/**
 * @description
 * CSP nonce를 생성하고 Content-Security-Policy 헤더를 설정합니다.
 */
const buildCsp = (nonce: string) => {
	/* dev에서는 React DevTools가 eval()을 사용하므로 unsafe-eval 허용. production은 strict. */
	const isDev = process.env.NODE_ENV === "development";
	const scriptSrc = `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${isDev ? " 'unsafe-eval'" : ""}`;
	return [
		"default-src 'self'",
		scriptSrc,
		"style-src 'self' 'unsafe-inline'",
		"img-src 'self' https://storage.googleapis.com data:",
		"font-src 'self'",
		"connect-src 'self' https://*.sentry.io",
		"frame-src 'none'",
		"object-src 'none'",
		"base-uri 'self'",
		"form-action 'self'",
	].join("; ");
};

/**
 * @description
 * Next.js proxy (구 middleware) — CSP nonce 주입, locale 리다이렉트 및 쿠키 설정.
 * Next 16에서 middleware 파일 컨벤션이 deprecated되어 proxy로 rename됨.
 */
export function proxy(request: NextRequest) {
	const url = new URL(request.url);

	// /en/... 또는 /ko/... 이면 → 접두사 제거 후 308 리다이렉트
	if (LOCALE_PREFIX_RE.test(url.pathname)) {
		const stripped = url.pathname.replace(LOCALE_PREFIX_RE, "") || "/";
		const to = new URL(stripped + url.search, url.origin);
		return NextResponse.redirect(to, 308);
	}

	/* 2027 정적 사이트(대표 요청): public/site/*.html 을 / 와 /{이름}.html 주소로 제공한다.
	   원복: 아래 세 블록과 STATIC_* · LEGACY_REDIRECTS 상수, next.config.mjs 의 beforeFiles rewrites, public/site · public/assets 를
	   지우면 기존 React 화면으로 돌아간다. */
	if (url.pathname === "/index.html") {
		// 화면 안의 index.html 링크는 대표 주소 / 로 보낸다 (같은 화면이 두 주소로 잡히지 않게)
		return NextResponse.redirect(new URL("/", url.origin), 308);
	}

	// 새 화면으로 바뀐 옛 React 경로 → 새 정적 화면
	const legacyTarget = LEGACY_REDIRECTS[url.pathname.split("/")[1] ?? ""];
	if (legacyTarget) {
		return NextResponse.redirect(new URL(legacyTarget, url.origin), 308);
	}

	if (url.pathname === "/" || STATIC_PAGE_RE.test(url.pathname)) {
		/* 주소를 public/site 파일로 넘기는 일은 next.config.mjs 의 rewrites(beforeFiles) 가 한다.
		   (proxy 에서 rewrite 하면 앞단 프록시 헤더에 따라 자기 자신에게 다시 요청을 보내는 경우가 있다.)
		   정적 화면은 인라인 script 를 쓰므로 이 응답만 CSP 를 따로 둔다. 앱의 다른 경로는 아래 strict CSP 그대로 유지. */
		const res = NextResponse.next();
		res.headers.set("Content-Security-Policy", STATIC_SITE_CSP);
		return res;
	}

	// CSP nonce 생성 및 정책 빌드 (요청·응답 양쪽에 동일 정책 적용)
	// btoa 사용: Edge Runtime 표준 Web API (Node Buffer 비의존). UUID는 ASCII라 동일 결과
	const nonce = btoa(crypto.randomUUID());
	const csp = buildCsp(nonce);

	const requestHeaders = new Headers(request.headers);
	requestHeaders.set("x-nonce", nonce);
	/* 요청헤더에 CSP가 있어야 Next가 nonce를 프레임워크 스크립트에 자동 부착한다 (strict-dynamic 동작 조건) */
	requestHeaders.set("Content-Security-Policy", csp);

	const response = NextResponse.next({ request: { headers: requestHeaders } });
	/**
	 * 운영에서는 CSP 강제(enforce). report-only는 검사기에서 high로 평가됨.
	 * 깨지는 inline script/style이 발견되면 nonce 부여 또는 정책 완화로 대응.
	 */
	response.headers.set("Content-Security-Policy", csp);

	// locale 쿠키 자동 설정
	if (!request.cookies.has(LOCALE_COOKIE_KEY)) {
		const acceptLanguage = request.headers.get("accept-language");
		let detectedLocale = DEFAULT_LOCALE;

		if (acceptLanguage) {
			const preferredLocale = acceptLanguage
				.split(",")
				.map((lang) => lang.split(";")[0].trim().substring(0, 2))
				.find((lang) => SUPPORTED_LOCALES.includes(lang));

			if (preferredLocale) {
				detectedLocale = preferredLocale;
			}
		}

		response.cookies.set(LOCALE_COOKIE_KEY, detectedLocale, {
			maxAge: 60 * 60 * 24 * 365,
			path: "/",
		});
	}

	return response;
}

export const config = {
	matcher: [
		"/((?!api|_next/static|_next/image|favicon.ico|images|fonts|media|assets/|site/|monitoring|robots.txt|sitemap.xml).*)",
	],
};
