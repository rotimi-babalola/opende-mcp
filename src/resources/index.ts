import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { registerStatesResource } from "./states.js";

export {
  STATES_REFERENCE_ENTRIES,
  STATES_RESOURCE_DESCRIPTION,
  STATES_RESOURCE_NAME,
  STATES_RESOURCE_PAYLOAD,
  STATES_RESOURCE_TITLE,
  STATES_RESOURCE_URI,
  registerStatesResource,
  type IsoBundeslandCode,
  type StateReferenceEntry,
  type StatesResourceNotes,
  type StatesResourcePayload,
} from "./states.js";

export function registerStaticResources(server: McpServer): string[] {
  return [registerStatesResource(server)];
}
