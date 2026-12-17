import React from 'react';
import { Box, Paintbrush, Grid2X2, Circle, Zap, Layers, Camera } from 'lucide-react';
import { STUDIO_WORKSPACES, type StudioWorkspaceId } from '../utils/studioWorkspace';
import { StudioCreditsButton } from './StudioCredits';
import { StudioProfileMenu, type StudioProfileProps } from './StudioProfileMenu';

const icons = { model: Box, livery: Paintbrush, uv: Grid2X2, materials: Circle, lights: Zap, extras: Layers, photoshoot: Camera };
const legacyTestIds = { model: 'workspace-model', livery: 'toggle-ai-livery-studio-btn', uv: 'topbar-uv-template-maker-btn', materials: 'workspace-materials', lights: 'toggle-emergency-lights', extras: 'workspace-extras', photoshoot: 'toggle-photoshooting' };

export function StudioWorkspaceNavigation({ active, onSelect, locked }: { active: StudioWorkspaceId; onSelect: (id: StudioWorkspaceId) => void; locked?: boolean }) {
  return <nav aria-label="Skytool Workspaces" className="min-w-0 flex-1 self-stretch overflow-x-auto [scrollbar-width:none]">
    <div role="tablist" aria-label="Skytool Workspaces" className="flex items-stretch h-full w-max mx-auto">
      {STUDIO_WORKSPACES.map((workspace, index) => {
        const Icon = icons[workspace.id], selected = active === workspace.id;
        return <button key={workspace.id} type="button" role="tab" id={`workspace-tab-${workspace.id}`} aria-selected={selected} aria-controls="studio-workspace" aria-disabled={locked && !selected}
          tabIndex={selected ? 0 : -1} data-testid={legacyTestIds[workspace.id]} data-workspace-tab={workspace.id} title={workspace.description}
          onClick={() => { if (!locked) onSelect(workspace.id); }}
          onKeyDown={event => {
            const offset = event.key === 'ArrowRight' ? 1 : event.key === 'ArrowLeft' ? -1 : 0;
            if (!offset && !['Home', 'End'].includes(event.key)) return;
            event.preventDefault(); event.stopPropagation(); if (locked) return;
            const next = event.key === 'Home' ? 0 : event.key === 'End' ? STUDIO_WORKSPACES.length - 1 : (index + offset + STUDIO_WORKSPACES.length) % STUDIO_WORKSPACES.length;
            onSelect(STUDIO_WORKSPACES[next].id); document.getElementById(`workspace-tab-${STUDIO_WORKSPACES[next].id}`)?.focus();
          }}
          className={`relative flex items-center justify-center gap-1.5 px-2.5 lg:px-4 text-[11px] font-medium border-b-2 transition-colors outline-none focus-visible:ring-1 focus-visible:ring-inset focus-visible:ring-[#87A8D9] ${selected ? 'bg-[#303030] border-[#FF8800] text-white' : 'border-transparent text-[#A5A5A5] hover:bg-[#282828] hover:text-white'} ${locked && !selected ? 'opacity-40' : ''}`}>
          <Icon size={13} className={selected ? 'text-[#FF8800]' : ''} /><span className="whitespace-nowrap">{workspace.label}</span>
        </button>;
      })}
    </div>
  </nav>;
}
export function StudioAccountArea(props: StudioProfileProps) {
  return <div role="region" aria-label="Account and Studio Credits" className="flex items-center gap-2 pl-2 border-l border-[#363636] shrink-0">
    <StudioCreditsButton /><StudioProfileMenu {...props} />
  </div>;
}
