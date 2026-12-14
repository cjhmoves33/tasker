const THROW_MATCHERS = new Set(["toThrow", "toThrowError"]);
const ERROR_CLASS = /^([A-Z]\w*)?Error$/;

const isNot = (node) =>
  node.type === "MemberExpression" && node.property.type === "Identifier" && node.property.name === "not";

const toThrowWhat = {
  meta: {
    type: "problem",
    messages: {
      onlyClass:
        '`{{matcher}}({{name}})`는 던져진 오류의 종류만 봐서, 다른 까닭으로 난 {{name}}에도 통과한다. 무엇이 던져졌는지 본다: 도메인 거부는 `{{matcher}}(new DomainError("코드"))`, 그 밖의 오류는 문구를 문자열이나 정규식으로 준다(`{{matcher}}(/^EACCES: /)`).',
      notOnlyClass:
        "`not.{{matcher}}({{name}})`는 {{name}}가 아닌 오류가 나도 통과한다. 아무것도 던지지 않아야 하면 `not.{{matcher}}()`를 쓴다.",
    },
  },
  create(context) {
    return {
      CallExpression(node) {
        const { callee } = node;
        if (callee.type !== "MemberExpression" || callee.property.type !== "Identifier") return;
        if (!THROW_MATCHERS.has(callee.property.name)) return;
        const [arg] = node.arguments;
        if (arg?.type !== "Identifier" || !ERROR_CLASS.test(arg.name)) return;
        context.report({
          node: arg,
          messageId: isNot(callee.object) ? "notOnlyClass" : "onlyClass",
          data: { matcher: callee.property.name, name: arg.name },
        });
      },
    };
  },
};

const KEEP_ONLY_OUTSIDE_FACTS =
  "주석에는 코드만 보고 알 수 없는 바깥 사정(플랫폼·라이브러리 동작, 지켜야 할 계약)만 남긴다.";
const HISTORY =
  /spec-v\d+|명세 ?\d+|사용자 이야기 ?\d+|UI 점검|티켓 ?\d+|리뷰 반영|사람 확인 뒤|사용자 결정|(?<![\w&#/])#[1-9]\d*(?![\w-])/gu;
const COMMENT_PATTERNS = [
  ["banner", /[─━═]{3,}|[-=*#]{4,}/gu],
  ["history", HISTORY],
  ["designDoc", /modules\.md|GLOSSARY|용어집/gu],
];
const TEST_FUNCTIONS = new Set(["describe", "it", "test"]);

const isTestCall = (callee) => {
  if (callee.type === "Identifier") return TEST_FUNCTIONS.has(callee.name);
  if (callee.type === "MemberExpression") return isTestCall(callee.object);
  if (callee.type === "CallExpression") return isTestCall(callee.callee);
  return false;
};

const testName = (arg) => {
  if (arg?.type === "Literal" && typeof arg.value === "string") return arg.value;
  if (arg?.type === "TemplateLiteral") return arg.quasis.map((q) => q.value.cooked ?? "").join("");
  return null;
};

const noHistoryComments = {
  meta: {
    type: "suggestion",
    messages: {
      banner: "구획 배너(`{{m}}`)를 쓰지 않는다. 묶음이 필요하면 파일을 나누거나 함수·타입 이름으로 드러낸다.",
      history: `주석에 작업 이력({{m}})을 적지 않는다. 어느 명세·이슈·점검에서 정했는지는 커밋 메시지와 이슈에 둔다(바깥 라이브러리의 이슈는 전체 주소로 적는다). ${KEEP_ONLY_OUTSIDE_FACTS}`,
      designDoc: `주석에서 설계 문서({{m}})를 가리키거나 옮겨 적지 않는다. 경계는 modules.md, 용어는 GLOSSARY.md가 원본이라, 바뀌면 그 문서를 고친다. 그 문서를 읽는 코드라면 경로는 상수 이름(\`GLOSSARY_PATH\`처럼)으로 드러내고, 주석에는 문서 이름 없이 읽는 형식만 적는다. ${KEEP_ONLY_OUTSIDE_FACTS}`,
      testName: "테스트 이름에 작업 이력({{m}})을 적지 않는다. 쓰는 쪽이 보는 동작으로 이름을 짓는다.",
    },
  },
  create(context) {
    const { sourceCode } = context;
    const reportMatch = (offset, match, messageId) => {
      const start = offset + match.index;
      context.report({
        loc: { start: sourceCode.getLocFromIndex(start), end: sourceCode.getLocFromIndex(start + match[0].length) },
        messageId,
        data: { m: match[0] },
      });
    };
    return {
      Program() {
        for (const comment of sourceCode.getAllComments()) {
          for (const [messageId, pattern] of COMMENT_PATTERNS) {
            for (const match of comment.value.matchAll(pattern)) reportMatch(comment.range[0] + 2, match, messageId);
          }
        }
      },
      CallExpression(node) {
        if (!isTestCall(node.callee)) return;
        const [arg] = node.arguments;
        const name = testName(arg);
        if (name === null) return;
        for (const match of name.matchAll(HISTORY)) {
          context.report({ node: arg, messageId: "testName", data: { m: match[0] } });
        }
      },
    };
  },
};

const noNonNullAssertion = {
  meta: {
    type: "problem",
    messages: {
      nonNull:
        "`!`로 없을 수 있는 값을 있다고 믿지 않는다. `if (x === undefined) throw new Error(…)`나 `return`으로 좁히거나, 값이 늘 있게 타입을 고친다(판별 합집합, 만든 값을 돌려받기). `?.`, `?? 기본값`, `[0]`으로 바꿔 없는 경우를 감추지 않는다.",
    },
  },
  create(context) {
    return {
      TSNonNullExpression(node) {
        context.report({ node, messageId: "nonNull" });
      },
    };
  },
};

const TS_SUPPRESS = /^[\s*/]*@ts-(expect-error|ignore|nocheck)\b/u;

const noTsSuppress = {
  meta: {
    type: "problem",
    messages: {
      suppress:
        "`@ts-{{d}}`로 타입 오류를 덮지 않는다. 바깥 값은 `unknown`으로 받아 `isRecord`·`typeof`·타입 가드 함수로 좁히고, 타입이 틀렸으면 타입을 고친다. 타입이 막는 틀린 값을 일부러 넣는 테스트처럼 고칠 길이 없어 보이면, 주석을 달지 말고 사용자에게 자리와 이유를 말하고 묻는다.",
    },
  },
  create(context) {
    const { sourceCode } = context;
    return {
      Program() {
        for (const comment of sourceCode.getAllComments()) {
          const match = TS_SUPPRESS.exec(comment.value);
          if (match) context.report({ loc: comment.loc, messageId: "suppress", data: { d: match[1] } });
        }
      },
    };
  },
};

export default {
  meta: { name: "tasker" },
  rules: {
    "to-throw-what": toThrowWhat,
    "no-history-comments": noHistoryComments,
    "no-non-null-assertion": noNonNullAssertion,
    "no-ts-suppress": noTsSuppress,
  },
};
