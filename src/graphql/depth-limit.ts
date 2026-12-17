import { GraphQLError, Kind, type SelectionSetNode, type ValidationContext, type ValidationRule } from 'graphql';
import { ErrorCode } from '../lib/errors/errors.ts';

/** Deepest field nesting a query may have. The app's own queries stay well under it. */
export const MAX_QUERY_DEPTH = 8;

/**
 * Refuses operations nested deeper than `maxDepth` fields, following fragments, so one request cannot make the
 * server walk an enormous tree. Introspection fields (`__schema`, `__type`) are not counted, so GraphiQL works.
 */
export function depthLimit(maxDepth = MAX_QUERY_DEPTH): ValidationRule {
  return (context) => ({
    OperationDefinition(operation) {
      const depth = selectionDepth(context, operation.selectionSet, new Set());
      if (depth > maxDepth) {
        context.reportError(
          new GraphQLError(`This query is nested ${depth} levels deep; the most allowed is ${maxDepth}.`, {
            nodes: [operation],
            extensions: { code: ErrorCode.BAD_USER_INPUT },
          }),
        );
      }
    },
  });
}

function selectionDepth(context: ValidationContext, set: SelectionSetNode, fragments: Set<string>): number {
  let deepest = 0;
  for (const selection of set.selections) {
    if (selection.kind === Kind.FIELD) {
      if (selection.name.value.startsWith('__')) continue;
      const below = selection.selectionSet ? selectionDepth(context, selection.selectionSet, fragments) : 0;
      deepest = Math.max(deepest, 1 + below);
    } else if (selection.kind === Kind.INLINE_FRAGMENT) {
      deepest = Math.max(deepest, selectionDepth(context, selection.selectionSet, fragments));
    } else {
      const name = selection.name.value;
      const fragment = context.getFragment(name);
      // A fragment that spreads itself is reported by graphql's own rules; don't loop on it.
      if (!fragment || fragments.has(name)) continue;
      deepest = Math.max(deepest, selectionDepth(context, fragment.selectionSet, new Set([...fragments, name])));
    }
  }
  return deepest;
}
