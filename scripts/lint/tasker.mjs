const THROW_MATCHERS = new Set(["toThrow", "toThrowError"]);
const ERROR_CLASS = /^([A-Z]\w*)?Error$/;

const isNot = (node) =>
  node.type === "MemberExpression" && node.property.type === "Identifier" && node.property.name === "not";

const toThrowWhat = {
  meta: {
    type: "problem",
    messages: {
      onlyClass:
        '`{{matcher}}({{name}})` 대신 `{{matcher}}(new DomainError("코드"))`나 `{{matcher}}(/문구/)`로 무엇이 던져졌는지 본다.',
      notOnlyClass: "`not.{{matcher}}({{name}})` 대신 `not.{{matcher}}()`를 쓴다.",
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
      banner: "구획 배너(`{{m}}`) 대신 파일을 나누거나 이름으로 묶음을 드러낸다.",
      history:
        "작업 이력({{m}})은 주석 대신 커밋 메시지와 이슈에 적는다. 바깥 라이브러리의 이슈나 명세는 전체 URL로 적는다.",
      designDoc: "설계 문서({{m}})를 가리키는 주석 대신 그 문서에 적는다.",
      testName: "테스트 이름에는 작업 이력({{m}}) 대신 쓰는 쪽이 보는 동작을 적는다.",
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
      nonNull: "`!` 대신 `if (x === undefined) throw new Error(…)`로 좁히거나 값이 늘 있게 타입을 고친다.",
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
      suppress: "`@ts-{{d}}` 대신 값을 `unknown`으로 받아 타입 가드로 좁히거나 타입을 고친다.",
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

const WINDOW_CLASSES = new Set(["BrowserWindow", "BaseWindow", "BrowserView", "WebContentsView"]);
const ONLY_WINDOW_FUNCTION = "createWindow";

const isInFunction = (node, name) => {
  for (let at = node.parent; at; at = at.parent) {
    if (at.type === "FunctionDeclaration" && at.id?.name === name) return true;
  }
  return false;
};

const oneWindow = {
  meta: {
    type: "problem",
    messages: {
      newWindow:
        "창은 `" +
        ONLY_WINDOW_FUNCTION +
        "`이 만드는 하나만 둔다. preload 브리지가 창마다 데이터 전체를 읽고 쓰는 권한을 주고, 화면이 둘이면 저마다 통째로 저장해 서로 덮어쓴다. 설정은 앱 화면의 대화상자로, 메뉴 막대 아이콘은 팝오버 대신 메뉴로 보인다.",
    },
  },
  create(context) {
    return {
      NewExpression(node) {
        const { callee } = node;
        const name = callee.type === "MemberExpression" ? callee.property.name : callee.name;
        if (!WINDOW_CLASSES.has(name) || isInFunction(node, ONLY_WINDOW_FUNCTION)) return;
        context.report({ node, messageId: "newWindow" });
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
    "one-window": oneWindow,
  },
};
