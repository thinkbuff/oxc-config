import { type ESTree, defineRule } from '@oxlint/plugins';

import { isMethodCall, walkAst, walkContains } from '../shared/ast.ts';

const TEST_CASE_MODIFIERS = new Set(['only', 'skip', 'fixme']);
const DEFAULT_IGNORED_KEY_PREFIXES = ['__e2e_'];

export type NoInitScriptStorageWithReloadOptions = {
  ignoreKeys?: string[];
  ignoreKeyPrefixes?: string[];
};

type InitScriptStorageOptions = {
  ignoreKeys: Set<string>;
  ignoreKeyPrefixes: string[];
};

function parseInitScriptStorageOptions(raw: unknown): InitScriptStorageOptions {
  const obj = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : undefined;
  const ignoreKeys = new Set<string>(
    Array.isArray(obj?.ignoreKeys) ? obj.ignoreKeys.filter((item): item is string => typeof item === 'string') : [],
  );
  const ignoreKeyPrefixes = Array.isArray(obj?.ignoreKeyPrefixes)
    ? obj.ignoreKeyPrefixes.filter((item): item is string => typeof item === 'string')
    : DEFAULT_IGNORED_KEY_PREFIXES;

  return { ignoreKeys, ignoreKeyPrefixes };
}

function isLocalStorageObject(node: ESTree.Node | null | undefined): boolean {
  if (!node) {
    return false;
  }

  if (node.type === 'Identifier') {
    return node.name === 'localStorage';
  }

  return (
    node.type === 'MemberExpression' &&
    !node.computed &&
    node.property?.type === 'Identifier' &&
    node.property.name === 'localStorage'
  );
}

function isMutableStorageKeyExpr(node: ESTree.Node | undefined, opts: InitScriptStorageOptions): boolean {
  if (!node) {
    return true;
  }

  if (node.type === 'Literal' && typeof node.value === 'string') {
    if (opts.ignoreKeys.has(node.value)) {
      return false;
    }

    if (opts.ignoreKeyPrefixes.some((prefix) => node.value.toString().startsWith(prefix))) {
      return false;
    }

    return true;
  }

  return true;
}

function isMutableStorageAddInitScript(node: ESTree.Node, opts: InitScriptStorageOptions): boolean {
  if (!isMethodCall(node, 'addInitScript')) {
    return false;
  }

  const callback = node.arguments[0];

  if (!callback) {
    return false;
  }

  return walkContains(callback, (candidate) => {
    if (!isMethodCall(candidate, 'setItem')) {
      return false;
    }

    const member = candidate.callee as ESTree.MemberExpression;

    if (!isLocalStorageObject(member.object as ESTree.Node)) {
      return false;
    }

    return isMutableStorageKeyExpr(candidate.arguments[0] as ESTree.Node | undefined, opts);
  });
}

function isTestCaseCall(node: ESTree.CallExpression): boolean {
  const { callee } = node;

  if (callee.type === 'Identifier') {
    return callee.name === 'test' || callee.name === 'it';
  }

  return (
    callee.type === 'MemberExpression' &&
    !callee.computed &&
    callee.object?.type === 'Identifier' &&
    (callee.object.name === 'test' || callee.object.name === 'it') &&
    callee.property?.type === 'Identifier' &&
    TEST_CASE_MODIFIERS.has(callee.property.name)
  );
}

export const noInitScriptStorageWithReloadRule = defineRule({
  meta: {
    type: 'problem',
    schema: [
      {
        type: 'object',
        properties: {
          ignoreKeys: {
            type: 'array',
            items: { type: 'string' },
          },
          ignoreKeyPrefixes: {
            type: 'array',
            items: { type: 'string' },
          },
        },
        additionalProperties: false,
      },
    ],
    docs: {
      description:
        'Disallow seeding mutable localStorage via addInitScript in Playwright tests that reload or navigate multiple times.',
    },
  },
  createOnce(context) {
    const seedingHelpers = new Set<string>();
    let currentOptions = parseInitScriptStorageOptions(undefined);

    function registerTopLevelHelper(stmt: ESTree.Statement): void {
      if (stmt.type === 'FunctionDeclaration' && stmt.id?.type === 'Identifier') {
        if (walkContains(stmt.body, (candidate) => isMutableStorageAddInitScript(candidate, currentOptions))) {
          seedingHelpers.add(stmt.id.name);
        }

        return;
      }

      if (stmt.type === 'VariableDeclaration') {
        for (const decl of stmt.declarations) {
          if (
            decl.id?.type === 'Identifier' &&
            decl.init &&
            (decl.init.type === 'ArrowFunctionExpression' || decl.init.type === 'FunctionExpression') &&
            walkContains(decl.init.body, (candidate) => isMutableStorageAddInitScript(candidate, currentOptions))
          ) {
            seedingHelpers.add(decl.id.name);
          }
        }
      }
    }

    return {
      Program(node: ESTree.Program) {
        seedingHelpers.clear();
        currentOptions = parseInitScriptStorageOptions(context.options?.[0]);

        for (const stmt of node.body) {
          registerTopLevelHelper(stmt);
        }
      },
      CallExpression(node: ESTree.CallExpression) {
        if (!isTestCaseCall(node)) {
          return;
        }

        const callback = [...node.arguments]
          .reverse()
          .find((arg) => arg.type === 'ArrowFunctionExpression' || arg.type === 'FunctionExpression');

        if (!callback || !('body' in callback)) {
          return;
        }

        let hasReload = false;
        let gotoCount = 0;
        const seedingCalls: ESTree.CallExpression[] = [];

        walkAst(callback.body, (candidate) => {
          if (isMethodCall(candidate, 'reload')) {
            hasReload = true;
          } else if (isMethodCall(candidate, 'goto')) {
            gotoCount += 1;
          }

          if (
            isMutableStorageAddInitScript(candidate, currentOptions) ||
            (candidate.type === 'CallExpression' &&
              candidate.callee?.type === 'Identifier' &&
              seedingHelpers.has(candidate.callee.name))
          ) {
            seedingCalls.push(candidate as ESTree.CallExpression);
          }
        });

        if (!hasReload && gotoCount < 2) {
          return;
        }

        for (const call of seedingCalls) {
          context.report({
            node: call,
            message:
              'Do not seed mutable localStorage via addInitScript in a test that reloads or navigates multiple times — addInitScript re-runs on every navigation and overwrites mutations; seed storage once after the first load or evaluate directly instead.',
          });
        }
      },
    };
  },
});
