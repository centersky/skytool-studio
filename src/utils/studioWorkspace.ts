import type { BlenderInteractionMode } from './blenderMeshOps';
import type { BlenderPropertiesTabId } from '../components/BlenderToolPanels';

export type StudioWorkspaceId = 'model' | 'livery' | 'uv' | 'materials' | 'lights' | 'photoshoot';
const WORKSPACE_DEFINITIONS: { id: StudioWorkspaceId; label: string; description: string; properties: BlenderPropertiesTabId[]; defaultProperty: BlenderPropertiesTabId; mode: BlenderInteractionMode }[] = [
  { id: 'model', label: 'Model', description: 'Geometry, parts and vehicle rig', properties: ['object', 'modifiers', 'data', 'world', 'tool', 'output'], defaultProperty: 'object', mode: 'OBJECT' },
  { id: 'livery', label: 'Livery', description: 'Paint, layers and AI design', properties: ['texture', 'material', 'tool', 'output'], defaultProperty: 'texture', mode: 'UV_PAINT' },
  { id: 'uv', label: 'UV Editor', description: 'Original UV templates and native UV editing', properties: ['texture', 'data', 'material', 'output'], defaultProperty: 'texture', mode: 'OBJECT' },
  { id: 'materials', label: 'Materials', description: 'Shaders, textures and preview lighting', properties: ['material', 'texture', 'world', 'render', 'output'], defaultProperty: 'material', mode: 'OBJECT' },
  { id: 'lights', label: 'Lights', description: 'Emergency lighting and flash controls', properties: [], defaultProperty: 'object', mode: 'OBJECT' },
  { id: 'photoshoot', label: 'Photoshoot', description: 'Studio cameras and rendered photos', properties: [], defaultProperty: 'render', mode: 'OBJECT' },
];
// Paused until generated proposals can reliably target verified vehicle surfaces/UVs.
export const STUDIO_WORKSPACES = WORKSPACE_DEFINITIONS.filter(workspace => workspace.id !== 'livery');
export const isStudioWorkspaceAvailable = (id: StudioWorkspaceId) => STUDIO_WORKSPACES.some(workspace => workspace.id === id);
export const workspaceDefinition = (id: StudioWorkspaceId) => WORKSPACE_DEFINITIONS.find(workspace => workspace.id === id)!;
/** Keep legacy callback identifiers compatible without exposing obsolete workspace names. */
export function workspaceFromLegacy(id: string): StudioWorkspaceId {
  if (id === 'Texture Paint' || id === 'UV Editing') return 'uv';
  if (id === 'Shading') return 'materials';
  if (id === 'Rendering') return 'photoshoot';
  return 'model';
}
