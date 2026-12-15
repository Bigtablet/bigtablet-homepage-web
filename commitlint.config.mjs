/**
 * @description 커밋 헤더에 한글이 있으면 실패시킨다.
 *
 * 조직 가이드(Bigtablet/.github `COMMIT_GUIDELINE.md`)는 헤더를 영어로 쓰게 하지만 문서에만 있었다.
 * design-system · notiiv-monorepo-web 과 같은 규칙이다. **본문은 보지 않는다.**
 */
const HANGUL_PATTERN = /\p{Script=Hangul}/u;

/** @type {import('@commitlint/types').UserConfig} */
export default {
	plugins: [
		{
			rules: {
				"header-english-only": ({ header }) => [
					!HANGUL_PATTERN.test(header ?? ""),
					"커밋 헤더는 영어로 작성합니다 (Bigtablet/.github COMMIT_GUIDELINE.md). 본문은 제한하지 않습니다.",
				],
			},
		},
	],
	rules: {
		"header-english-only": [2, "always"],
		// git-workflow.md 기준 허용 라벨
		"type-enum": [
			2,
			"always",
			[
				"feat",
				"fix",
				"bug",
				"merge",
				"deploy",
				"docs",
				"delete",
				"note",
				"style",
				"config",
				"refactor",
				"etc",
				"tada",
			],
		],
		"type-empty": [2, "never"],
		"subject-empty": [2, "never"],
		"subject-case": [0], // 대소문자 제한 없음 (camelCase 허용)
		"header-max-length": [2, "always", 100],
	},
	// "type: subject" 형식 파싱
	parserPreset: {
		parserOpts: {
			headerPattern: /^(\w+):\s(.+)$/,
			headerCorrespondence: ["type", "subject"],
		},
	},
};
