// Node filesystem consumers do not need the ORM-backed server adapter.
export { createNodeFileSystem, type INodeFileSystem } from '../server/createNodeFileSystem';
