import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { registerAutobahnenResource } from "./autobahnen.js";
import { registerStatesResource } from "./states.js";

export {
  AUTOBAHNEN_REFERENCE_ENTRIES,
  AUTOBAHNEN_RESOURCE_DESCRIPTION,
  AUTOBAHNEN_RESOURCE_NAME,
  AUTOBAHNEN_RESOURCE_PAYLOAD,
  AUTOBAHNEN_RESOURCE_TITLE,
  AUTOBAHNEN_RESOURCE_URI,
  registerAutobahnenResource,
  type AutobahnOrientation,
  type AutobahnReferenceEntry,
  type AutobahnTier,
  type AutobahnenResourcePayload,
} from "./autobahnen.js";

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
  return [registerStatesResource(server), registerAutobahnenResource(server)];
}
