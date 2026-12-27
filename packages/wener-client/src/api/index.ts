export * from './anthropic';
export * from './gemini';
export * from './generate-message/schema';
export * from './jina';
export * from './openai';
// Keep the original protocol metadata here; hosted services are opt-in via ./api/schema.
export {
	type ApiEndpoint,
	type ApiEndpointDef,
	ApiEndpointDefs,
	ApiFamily,
	ApiHttpMethod,
	ApiType,
	type ApiTypeDef,
	ApiTypeDefs,
	getApiEndpointDefs,
	getApiTypeDef,
	ModelCapability,
	parseApiEndpoint,
	parseApiTypeFromEndpoint,
} from './schema';
export * from './sdapi';
export * from './systemone';
