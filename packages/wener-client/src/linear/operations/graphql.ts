import { LinearServiceError, LinearServiceErrorCodes } from '../errors';
import type { LinearCallOptions } from '../interface';
import { isLinearRecord, type LinearGraphqlTransport, type LinearRequestOptions } from '../transport';

const TYPE_REF_FRAGMENT = `fragment TypeRef on __Type {
  kind
  name
  ofType {
    kind
    name
    ofType {
      kind
      name
      ofType {
        kind
        name
        ofType {
          kind
          name
          ofType {
            kind
            name
            ofType {
              kind
              name
              ofType {
                kind
                name
              }
            }
          }
        }
      }
    }
  }
}`;

const INPUT_VALUE_FRAGMENT = `fragment InputValue on __InputValue {
  name
  description
  type { ...TypeRef }
  defaultValue
}`;

const FULL_TYPE_FRAGMENT = `fragment FullType on __Type {
  kind
  name
  description
  fields(includeDeprecated: true) {
    name
    description
    args { ...InputValue }
    type { ...TypeRef }
    isDeprecated
    deprecationReason
  }
  inputFields { ...InputValue }
  interfaces { ...TypeRef }
  enumValues(includeDeprecated: true) {
    name
    description
    isDeprecated
    deprecationReason
  }
  possibleTypes { ...TypeRef }
}`;

export const LINEAR_INTROSPECTION_QUERY = `query LinearIntrospectSchema {
  __schema {
    queryType { name }
    mutationType { name }
    subscriptionType { name }
    types { ...FullType }
    directives {
      name
      description
      locations
      args { ...InputValue }
    }
  }
}
${FULL_TYPE_FRAGMENT}
${INPUT_VALUE_FRAGMENT}
${TYPE_REF_FRAGMENT}`;

export const LINEAR_INTROSPECTION_TYPE_QUERY = `query LinearIntrospectType($name: String!) {
  __type(name: $name) {
    ...FullType
  }
}
${FULL_TYPE_FRAGMENT}
${INPUT_VALUE_FRAGMENT}
${TYPE_REF_FRAGMENT}`;

export interface LinearExecuteGraphqlParams {
	query: string;
	variables?: Record<string, unknown>;
	operationName?: string;
}

export interface LinearIntrospectSchemaParams {
	typeName?: string;
}

export interface LinearGraphqlOperations {
	executeGraphql(
		input: LinearExecuteGraphqlParams,
		options?: LinearRequestOptions,
	): Promise<{ data: Record<string, unknown> }>;
	introspectSchema(
		input?: LinearIntrospectSchemaParams,
		options?: LinearCallOptions,
	): Promise<{ schema?: Record<string, unknown>; type?: Record<string, unknown> }>;
}

export function createLinearGraphqlOperations(transport: LinearGraphqlTransport): LinearGraphqlOperations {
	return {
		async executeGraphql(input, options = {}) {
			const data = await transport.request(input.query, input.variables ?? {}, {
				...options,
				...(input.operationName ? { operationName: input.operationName } : {}),
			});
			return { data };
		},
		async introspectSchema(input = {}, options = {}) {
			if (input.typeName) {
				const data = await transport.request(LINEAR_INTROSPECTION_TYPE_QUERY, { name: input.typeName }, options);
				const found = data.__type;
				if (!isLinearRecord(found)) {
					throw new LinearServiceError(LinearServiceErrorCodes.NotFound, 'Linear GraphQL type not found');
				}
				return { type: found };
			}
			const data = await transport.request(LINEAR_INTROSPECTION_QUERY, {}, options);
			const schema = data.__schema;
			if (!isLinearRecord(schema)) {
				throw new LinearServiceError(LinearServiceErrorCodes.OperationFailed, 'Linear service operation failed');
			}
			return { schema };
		},
	};
}
