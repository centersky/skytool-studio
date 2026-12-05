import React from 'react';

export type LeftShowcaseToolId =
  | 'select_box'
  | 'cursor'
  | 'move'
  | 'rotate'
  | 'scale'
  | 'transform'
  | 'annotate'
  | 'measure'
  | 'add_cube'
  | 'extrude_out'
  | 'inset_deflate'
  | 'bevel_chamfer'
  | 'loop_cut'
  | 'knife_cut'
  | 'subdivide'
  | 'mirror_x'
  | 'shade_smooth'
  | 'reset_mesh';

interface ToolShowcaseMeta {
  title: string;
  shortcut: string;
  summary: string;
  accent: string;
}

export const LEFT_TOOL_SHOWCASE: Record<LeftShowcaseToolId, ToolShowcaseMeta> = {
  select_box: {
    title: 'Select Box',
    shortcut: 'W',
    summary: 'Selects vehicle parts and bones in the 3D viewport.',
    accent: '#5B8DEF',
  },
  cursor: {
    title: '3D Cursor',
    shortcut: 'Shift+Space',
    summary: 'Places the 3D spawn origin anywhere on a surface or floor.',
    accent: '#EF4444',
  },
  move: {
    title: 'Move (Grab)',
    shortcut: 'G',
    summary: 'Moves the selected part along X, Y, or Z with optional snapping.',
    accent: '#E23D49',
  },
  rotate: {
    title: 'Rotate',
    shortcut: 'R',
    summary: 'Rotates the selected part smoothly around its local pivot.',
    accent: '#63B62A',
  },
  scale: {
    title: 'Scale',
    shortcut: 'S',
    summary: 'Resizes the selected part uniformly or along individual axes.',
    accent: '#3E82F7',
  },
  transform: {
    title: 'Transform Gizmo',
    shortcut: 'T',
    summary: 'Activates and cycles between Move, Rotate, and Scale handles.',
    accent: '#FF8800',
  },
  annotate: {
    title: 'Annotate',
    shortcut: 'D',
    summary: 'Sketches freehand 3D notes directly onto the model or viewport.',
    accent: '#FF8800',
  },
  measure: {
    title: 'Measure Ruler',
    shortcut: 'M',
    summary: 'Measures real 3D distances in meters between any two points.',
    accent: '#38BDF8',
  },
  add_cube: {
    title: 'Add Cube',
    shortcut: 'Shift+A',
    summary: 'Spawns a new cube mesh primitive at the current 3D Cursor.',
    accent: '#FF8800',
  },
  extrude_out: {
    title: 'Extrude Region',
    shortcut: 'E',
    summary: 'Pushes surface faces outward along their normals to add depth.',
    accent: '#FF8800',
  },
  inset_deflate: {
    title: 'Inset / Deflate',
    shortcut: 'I',
    summary: 'Pulls surface faces inward along their normals to recess panels.',
    accent: '#60A5FA',
  },
  bevel_chamfer: {
    title: 'Bevel Edges',
    shortcut: 'Ctrl+B',
    summary: 'Chamfers sharp corners into angled bevels for softer highlights.',
    accent: '#F59E0B',
  },
  loop_cut: {
    title: 'Loop Cut',
    shortcut: 'Ctrl+R',
    summary: 'Slides a live ring guide across the mesh and slices along an axis.',
    accent: '#FACC15',
  },
  knife_cut: {
    title: 'Knife Cut',
    shortcut: 'K',
    summary: 'Draws a custom 3D cut line between two clicks to slice faces.',
    accent: '#FF6B35',
  },
  subdivide: {
    title: 'Subdivide Mesh',
    shortcut: 'Subdiv',
    summary: 'Splits each triangle into four smaller faces for finer detail.',
    accent: '#34D399',
  },
  mirror_x: {
    title: 'Mirror X-Axis',
    shortcut: 'Ctrl+M',
    summary: 'Mirrors the selected geometry symmetrically across the X = 0 axis.',
    accent: '#A78BFA',
  },
  shade_smooth: {
    title: 'Shade Smooth',
    shortcut: 'Smooth',
    summary: 'Blends vertex normals across faces for smooth curved reflections.',
    accent: '#F472B6',
  },
  reset_mesh: {
    title: 'Reset Mesh',
    shortcut: 'Reset',
    summary: 'Restores the selected part back to its base geometry.',
    accent: '#9CA3AF',
  },
};

const StageBackdrop: React.FC = () => (
  <>
    <defs>
      <radialGradient id="skyStageGlow" cx="50%" cy="45%" r="60%">
        <stop offset="0%" stopColor="#263040" stopOpacity="0.55" />
        <stop offset="100%" stopColor="#121316" stopOpacity="0" />
      </radialGradient>
      <linearGradient id="skyIsoTop" x1="0%" y1="0%" x2="100%" y2="100%">
        <stop offset="0%" stopColor="#4B6284" />
        <stop offset="100%" stopColor="#354660" />
      </linearGradient>
      <linearGradient id="skyIsoLeft" x1="0%" y1="0%" x2="0%" y2="100%">
        <stop offset="0%" stopColor="#314158" />
        <stop offset="100%" stopColor="#222D3D" />
      </linearGradient>
      <linearGradient id="skyIsoRight" x1="0%" y1="0%" x2="0%" y2="100%">
        <stop offset="0%" stopColor="#232E3E" />
        <stop offset="100%" stopColor="#18202C" />
      </linearGradient>
      <linearGradient id="skyAccentFace" x1="0%" y1="0%" x2="100%" y2="100%">
        <stop offset="0%" stopColor="#FF9E3D" stopOpacity="0.85" />
        <stop offset="100%" stopColor="#D96B16" stopOpacity="0.75" />
      </linearGradient>
      <radialGradient id="skySmoothSphere" cx="35%" cy="30%" r="65%">
        <stop offset="0%" stopColor="#FBCFE8" />
        <stop offset="35%" stopColor="#60A5FA" />
        <stop offset="75%" stopColor="#2A3E5E" />
        <stop offset="100%" stopColor="#111827" />
      </radialGradient>
      <filter id="skySoftGlow" x="-30%" y="-30%" width="160%" height="160%">
        <feGaussianBlur stdDeviation="2" result="blur" />
        <feMerge>
          <feMergeNode in="blur" />
          <feMergeNode in="SourceGraphic" />
        </feMerge>
      </filter>
    </defs>
    <rect width="200" height="92" fill="url(#skyStageGlow)" />
    <g opacity="0.28" stroke="#64748B" strokeWidth="0.6">
      <line x1="20" y1="74" x2="180" y2="74" />
      <line x1="36" y1="64" x2="164" y2="64" />
      <line x1="45" y1="84" x2="72" y2="56" />
      <line x1="100" y1="84" x2="100" y2="56" />
      <line x1="155" y1="84" x2="128" y2="56" />
    </g>
  </>
);

const ShowcaseAnimation: React.FC<{ toolId: LeftShowcaseToolId }> = ({ toolId }) => {
  switch (toolId) {
    case 'select_box':
      return (
        <svg viewBox="0 0 200 92" className="w-full h-full">
          <StageBackdrop />
          <g className="animate-[skySelectHighlight_2.6s_cubic-bezier(0.22,1,0.36,1)_infinite]">
            <polygon points="100,24 128,37 100,50 72,37" fill="url(#skyIsoTop)" stroke="#7AA7E9" strokeWidth="1.2" />
            <polygon points="72,37 100,50 100,72 72,59" fill="url(#skyIsoLeft)" stroke="#7AA7E9" strokeWidth="1.2" />
            <polygon points="128,37 100,50 100,72 128,59" fill="url(#skyIsoRight)" stroke="#7AA7E9" strokeWidth="1.2" />
          </g>
          <rect
            x="54" y="14" width="92" height="64" rx="2.5"
            fill="#5B8DEF" fillOpacity="0.14" stroke="#8AB4F8" strokeWidth="1.3" strokeDasharray="4 3"
            style={{ transformOrigin: '54px 14px' }}
            className="animate-[skyMarqueeSweep_2.6s_cubic-bezier(0.22,1,0.36,1)_infinite]"
          />
          <g className="animate-[skyMarqueeCursor_2.6s_cubic-bezier(0.22,1,0.36,1)_infinite]">
            <polygon points="142,72 142,84 146,80 150,86 152,85 148,79 153,79" fill="#FFFFFF" stroke="#111111" strokeWidth="0.7" />
          </g>
        </svg>
      );

    case 'cursor':
      return (
        <svg viewBox="0 0 200 92" className="w-full h-full">
          <StageBackdrop />
          <circle
            cx="120" cy="54" r="14"
            fill="none" stroke="#EF4444" strokeWidth="1.2"
            style={{ transformOrigin: '120px 54px' }}
            className="animate-[skyRipple_2.6s_ease-out_infinite]"
          />
          <g className="animate-[skyCursorMove_2.6s_cubic-bezier(0.22,1,0.36,1)_infinite]">
            <circle cx="84" cy="58" r="11" fill="none" stroke="#EF4444" strokeWidth="2.4" filter="url(#skySoftGlow)" />
            <circle cx="84" cy="58" r="11" fill="none" stroke="#FFFFFF" strokeWidth="1.4" strokeDasharray="4 4" />
            <line x1="66" y1="58" x2="102" y2="58" stroke="#E5E7EB" strokeWidth="1" />
            <line x1="84" y1="40" x2="84" y2="76" stroke="#E5E7EB" strokeWidth="1" />
            <circle cx="84" cy="58" r="2.2" fill="#FFFFFF" />
          </g>
        </svg>
      );

    case 'move':
      return (
        <svg viewBox="0 0 200 92" className="w-full h-full">
          <StageBackdrop />
          <g opacity="0.25">
            <polygon points="82,28 106,39 82,50 58,39" fill="none" stroke="#94A3B8" strokeDasharray="3 2" />
            <polygon points="58,39 82,50 82,68 58,57" fill="none" stroke="#94A3B8" strokeDasharray="3 2" />
            <polygon points="106,39 82,50 82,68 106,57" fill="none" stroke="#94A3B8" strokeDasharray="3 2" />
          </g>
          <g className="animate-[skyGlideMove_2.5s_cubic-bezier(0.22,1,0.36,1)_infinite]">
            <polygon points="82,28 106,39 82,50 58,39" fill="url(#skyIsoTop)" stroke="#FF8800" strokeWidth="1.2" />
            <polygon points="58,39 82,50 82,68 58,57" fill="url(#skyIsoLeft)" stroke="#FF8800" strokeWidth="1.2" />
            <polygon points="106,39 82,50 82,68 106,57" fill="url(#skyIsoRight)" stroke="#FF8800" strokeWidth="1.2" />
            <line x1="82" y1="48" x2="122" y2="48" stroke="#E23D49" strokeWidth="2.2" filter="url(#skySoftGlow)" />
            <polygon points="122,44 130,48 122,52" fill="#E23D49" />
            <line x1="82" y1="48" x2="82" y2="12" stroke="#3E82F7" strokeWidth="2.2" filter="url(#skySoftGlow)" />
            <polygon points="78,13 82,5 86,13" fill="#3E82F7" />
          </g>
        </svg>
      );

    case 'rotate':
      return (
        <svg viewBox="0 0 200 92" className="w-full h-full">
          <StageBackdrop />
          <circle cx="100" cy="46" r="30" fill="none" stroke="#63B62A" strokeWidth="1.4" opacity="0.55" />
          <ellipse cx="100" cy="46" rx="30" ry="11" fill="none" stroke="#E23D49" strokeWidth="1.3" opacity="0.55" />
          <path
            d="M 100 16 A 30 30 0 0 1 128 36"
            fill="none" stroke="#A3E635" strokeWidth="2.8" strokeLinecap="round" filter="url(#skySoftGlow)"
            className="animate-[skyBlinkSmooth_2.6s_ease-in-out_infinite]"
          />
          <g style={{ transformOrigin: '100px 46px' }} className="animate-[skySpinSmooth_2.8s_cubic-bezier(0.22,1,0.36,1)_infinite]">
            <polygon points="100,27 120,37 100,47 80,37" fill="url(#skyIsoTop)" stroke="#FF8800" strokeWidth="1.2" />
            <polygon points="80,37 100,47 100,64 80,54" fill="url(#skyIsoLeft)" stroke="#FF8800" strokeWidth="1.2" />
            <polygon points="120,37 100,47 100,64 120,54" fill="url(#skyIsoRight)" stroke="#FF8800" strokeWidth="1.2" />
          </g>
        </svg>
      );

    case 'scale':
      return (
        <svg viewBox="0 0 200 92" className="w-full h-full">
          <StageBackdrop />
          <rect x="70" y="22" width="60" height="48" fill="none" stroke="#475569" strokeDasharray="3 2" strokeWidth="1" />
          <g style={{ transformOrigin: '100px 46px' }} className="animate-[skyScaleCube_2.5s_cubic-bezier(0.22,1,0.36,1)_infinite]">
            <polygon points="100,26 124,37 100,48 76,37" fill="url(#skyIsoTop)" stroke="#3E82F7" strokeWidth="1.3" />
            <polygon points="76,37 100,48 100,66 76,55" fill="url(#skyIsoLeft)" stroke="#3E82F7" strokeWidth="1.3" />
            <polygon points="124,37 100,48 100,66 124,55" fill="url(#skyIsoRight)" stroke="#3E82F7" strokeWidth="1.3" />
            <line x1="100" y1="46" x2="136" y2="46" stroke="#E23D49" strokeWidth="1.8" />
            <rect x="134" y="42.5" width="6.5" height="6.5" rx="1" fill="#E23D49" />
            <line x1="100" y1="46" x2="100" y2="12" stroke="#3E82F7" strokeWidth="1.8" />
            <rect x="96.7" y="8" width="6.5" height="6.5" rx="1" fill="#3E82F7" />
          </g>
        </svg>
      );

    case 'transform':
      return (
        <svg viewBox="0 0 200 92" className="w-full h-full">
          <StageBackdrop />
          <circle cx="100" cy="46" r="27" fill="none" stroke="#63B62A" strokeWidth="1.5" opacity="0.65" />
          <g style={{ transformOrigin: '100px 46px' }} className="animate-[skySpinSmooth_3.4s_ease-in-out_infinite]">
            <polygon points="100,29 118,38 100,47 82,38" fill="url(#skyIsoTop)" stroke="#FF8800" strokeWidth="1.3" />
            <polygon points="82,38 100,47 100,62 82,53" fill="url(#skyIsoLeft)" stroke="#FF8800" strokeWidth="1.3" />
            <polygon points="118,38 100,47 100,62 118,53" fill="url(#skyIsoRight)" stroke="#FF8800" strokeWidth="1.3" />
          </g>
          <line x1="100" y1="46" x2="138" y2="46" stroke="#E23D49" strokeWidth="2.1" />
          <polygon points="138,42 146,46 138,50" fill="#E23D49" />
          <line x1="100" y1="46" x2="100" y2="10" stroke="#3E82F7" strokeWidth="2.1" />
          <polygon points="96,11 100,3 104,11" fill="#3E82F7" />
        </svg>
      );

    case 'annotate':
      return (
        <svg viewBox="0 0 200 92" className="w-full h-full">
          <StageBackdrop />
          <path d="M40 62 L54 44 L86 30 L132 30 L158 46 L162 62 Z" fill="#212834" stroke="#475569" strokeWidth="1.2" />
          <circle cx="66" cy="63" r="9" fill="#141820" stroke="#475569" strokeWidth="1.2" />
          <circle cx="138" cy="63" r="9" fill="#141820" stroke="#475569" strokeWidth="1.2" />
          <path
            d="M52 50 Q 88 22, 118 42 T 152 34"
            fill="none" stroke="#FF8800" strokeWidth="3" strokeLinecap="round"
            strokeDasharray="140" strokeDashoffset="140" filter="url(#skySoftGlow)"
            className="animate-[skyDrawLine_2.6s_cubic-bezier(0.22,1,0.36,1)_infinite]"
          />
          <g className="animate-[skyPenTip_2.6s_cubic-bezier(0.22,1,0.36,1)_infinite]">
            <polygon points="152,34 159,20 164,25" fill="#F8FAFC" stroke="#111111" strokeWidth="0.7" />
          </g>
        </svg>
      );

    case 'measure':
      return (
        <svg viewBox="0 0 200 92" className="w-full h-full">
          <StageBackdrop />
          <polygon points="50,36 150,36 164,46 64,46" fill="url(#skyIsoTop)" stroke="#475569" strokeWidth="1.1" />
          <rect x="64" y="46" width="100" height="24" fill="url(#skyIsoLeft)" stroke="#475569" strokeWidth="1.1" />
          <line x1="50" y1="24" x2="150" y2="24" stroke="#38BDF8" strokeWidth="2" strokeDasharray="4 2.5" filter="url(#skySoftGlow)" />
          <line x1="50" y1="19" x2="50" y2="34" stroke="#38BDF8" strokeWidth="1.3" />
          <line x1="150" y1="19" x2="150" y2="34" stroke="#38BDF8" strokeWidth="1.3" className="animate-[skyMeasureSlide_2.6s_cubic-bezier(0.22,1,0.36,1)_infinite]" />
          <circle cx="50" cy="24" r="3.2" fill="#BAE6FD" />
          <circle cx="150" cy="24" r="3.2" fill="#BAE6FD" className="animate-[skyMeasureSlide_2.6s_cubic-bezier(0.22,1,0.36,1)_infinite]" />
          <rect x="78" y="9" width="44" height="15" rx="3.5" fill="#0F172A" stroke="#38BDF8" strokeWidth="1.1" />
          <text x="100" y="19.5" textAnchor="middle" fill="#E0F2FE" fontSize="8.5" fontFamily="monospace" fontWeight="bold">1.84 m</text>
        </svg>
      );

    case 'add_cube':
      return (
        <svg viewBox="0 0 200 92" className="w-full h-full">
          <StageBackdrop />
          <circle cx="100" cy="64" r="11" fill="none" stroke="#EF4444" strokeWidth="1.8" opacity="0.8" />
          <circle cx="100" cy="64" r="11" fill="none" stroke="#FFFFFF" strokeWidth="1" strokeDasharray="3 3" opacity="0.8" />
          <g style={{ transformOrigin: '100px 64px' }} className="animate-[skyPopCube_2.5s_cubic-bezier(0.22,1,0.36,1)_infinite]">
            <polygon points="100,18 130,32 100,46 70,32" fill="url(#skyIsoTop)" stroke="#FF8800" strokeWidth="1.4" />
            <polygon points="70,32 100,46 100,68 70,54" fill="url(#skyIsoLeft)" stroke="#FF8800" strokeWidth="1.4" />
            <polygon points="130,32 100,46 100,68 130,54" fill="url(#skyIsoRight)" stroke="#FF8800" strokeWidth="1.4" />
          </g>
        </svg>
      );

    case 'extrude_out':
      return (
        <svg viewBox="0 0 200 92" className="w-full h-full">
          <StageBackdrop />
          <polygon points="48,30 88,30 100,40 60,40" fill="url(#skyIsoTop)" stroke="#64748B" strokeWidth="1.1" />
          <rect x="60" y="40" width="40" height="30" fill="url(#skyIsoLeft)" stroke="#64748B" strokeWidth="1.1" />
          <polygon points="48,30 60,40 60,70 48,60" fill="url(#skyIsoRight)" stroke="#64748B" strokeWidth="1.1" />
          <g className="animate-[skyExtrudeGrow_2.5s_cubic-bezier(0.22,1,0.36,1)_infinite]">
            <polygon points="88,30 132,30 144,40 100,40" fill="url(#skyIsoTop)" stroke="#FF8800" strokeWidth="1.3" />
            <rect x="100" y="40" width="44" height="30" fill="url(#skyAccentFace)" stroke="#FF8800" strokeWidth="1.4" />
          </g>
          <line x1="122" y1="55" x2="164" y2="55" stroke="#FACC15" strokeWidth="2.2" filter="url(#skySoftGlow)" />
          <polygon points="164,51 172,55 164,59" fill="#FACC15" />
        </svg>
      );

    case 'inset_deflate':
      return (
        <svg viewBox="0 0 200 92" className="w-full h-full">
          <StageBackdrop />
          <rect x="52" y="16" width="96" height="58" rx="3" fill="url(#skyIsoLeft)" stroke="#60A5FA" strokeWidth="1.4" />
          <line x1="52" y1="16" x2="72" y2="28" stroke="#475569" strokeWidth="1" />
          <line x1="148" y1="16" x2="128" y2="28" stroke="#475569" strokeWidth="1" />
          <line x1="52" y1="74" x2="72" y2="62" stroke="#475569" strokeWidth="1" />
          <line x1="148" y1="74" x2="128" y2="62" stroke="#475569" strokeWidth="1" />
          <rect
            x="66" y="24" width="68" height="42" rx="2"
            fill="url(#skyAccentFace)" stroke="#FF8800" strokeWidth="1.5"
            style={{ transformOrigin: '100px 45px' }}
            className="animate-[skyInsetShrink_2.5s_cubic-bezier(0.22,1,0.36,1)_infinite]"
          />
        </svg>
      );

    case 'bevel_chamfer':
      return (
        <svg viewBox="0 0 200 92" className="w-full h-full">
          <StageBackdrop />
          <polyline points="122,20 144,20 144,42" fill="none" stroke="#64748B" strokeDasharray="3 2.5" strokeWidth="1.2" />
          <polygon points="56,72 56,20 122,20 144,42 144,72" fill="url(#skyIsoLeft)" stroke="#64748B" strokeWidth="1.3" />
          <line x1="122" y1="20" x2="144" y2="42" stroke="#FF8800" strokeWidth="3.5" strokeLinecap="round" filter="url(#skySoftGlow)" className="animate-[skyBlinkSmooth_2s_ease-in-out_infinite]" />
          <polygon points="116,20 122,20 144,42 138,42" fill="#FF9E3D" fillOpacity="0.45" className="animate-[skyBlinkSmooth_2s_ease-in-out_infinite]" />
        </svg>
      );

    case 'loop_cut':
      return (
        <svg viewBox="0 0 200 92" className="w-full h-full">
          <StageBackdrop />
          <polygon points="46,24 142,24 156,38 60,38" fill="url(#skyIsoTop)" stroke="#64748B" strokeWidth="1.2" />
          <rect x="60" y="38" width="96" height="32" fill="url(#skyIsoLeft)" stroke="#64748B" strokeWidth="1.2" />
          <polygon points="46,24 60,38 60,70 46,56" fill="url(#skyIsoRight)" stroke="#64748B" strokeWidth="1.2" />
          <g className="animate-[skyLoopGlide_2.6s_cubic-bezier(0.22,1,0.36,1)_infinite]">
            <polyline points="92,24 106,38 106,70" fill="none" stroke="#FACC15" strokeWidth="2.8" filter="url(#skySoftGlow)" />
            <circle cx="92" cy="24" r="2.8" fill="#FEF08A" />
            <circle cx="106" cy="38" r="2.8" fill="#FEF08A" />
            <circle cx="106" cy="70" r="2.8" fill="#FEF08A" />
          </g>
        </svg>
      );

    case 'knife_cut':
      return (
        <svg viewBox="0 0 200 92" className="w-full h-full">
          <StageBackdrop />
          <polygon points="48,18 152,18 152,72 48,72" fill="url(#skyIsoLeft)" stroke="#64748B" strokeWidth="1.3" />
          <line
            x1="56" y1="62" x2="144" y2="26"
            stroke="#FF6B35" strokeWidth="2.8" strokeLinecap="round"
            strokeDasharray="110" strokeDashoffset="110" filter="url(#skySoftGlow)"
            className="animate-[skyDrawLine_2.4s_cubic-bezier(0.22,1,0.36,1)_infinite]"
          />
          <circle cx="56" cy="62" r="4" fill="#FACC15" stroke="#181818" strokeWidth="1" />
          <circle cx="144" cy="26" r="4" fill="#FF6B35" stroke="#181818" strokeWidth="1" className="animate-[skyBlinkSmooth_2.4s_ease-in-out_infinite]" />
        </svg>
      );

    case 'subdivide':
      return (
        <svg viewBox="0 0 200 92" className="w-full h-full">
          <StageBackdrop />
          <rect x="60" y="16" width="80" height="58" rx="1.5" fill="url(#skyIsoLeft)" stroke="#34D399" strokeWidth="1.5" />
          <g className="animate-[skySubdivReveal_2.4s_ease-in-out_infinite]">
            <line x1="100" y1="16" x2="100" y2="74" stroke="#34D399" strokeWidth="1.4" />
            <line x1="60" y1="45" x2="140" y2="45" stroke="#34D399" strokeWidth="1.4" />
            <line x1="60" y1="16" x2="100" y2="45" stroke="#6EE7B7" strokeWidth="0.9" opacity="0.7" />
            <line x1="140" y1="16" x2="100" y2="45" stroke="#6EE7B7" strokeWidth="0.9" opacity="0.7" />
            <line x1="60" y1="74" x2="100" y2="45" stroke="#6EE7B7" strokeWidth="0.9" opacity="0.7" />
            <line x1="140" y1="74" x2="100" y2="45" stroke="#6EE7B7" strokeWidth="0.9" opacity="0.7" />
            <circle cx="100" cy="45" r="3" fill="#A7F3D0" />
          </g>
        </svg>
      );

    case 'mirror_x':
      return (
        <svg viewBox="0 0 200 92" className="w-full h-full">
          <StageBackdrop />
          <line x1="100" y1="10" x2="100" y2="82" stroke="#E23D49" strokeWidth="1.8" strokeDasharray="4 3" filter="url(#skySoftGlow)" />
          <polygon points="48,30 92,22 92,66 48,58" fill="url(#skyIsoLeft)" stroke="#A78BFA" strokeWidth="1.4" />
          <polygon
            points="152,30 108,22 108,66 152,58"
            fill="url(#skyAccentFace)" stroke="#FF8800" strokeWidth="1.4"
            style={{ transformOrigin: '100px 44px' }}
            className="animate-[skyMirrorFlip_2.5s_cubic-bezier(0.22,1,0.36,1)_infinite]"
          />
        </svg>
      );

    case 'shade_smooth':
      return (
        <svg viewBox="0 0 200 92" className="w-full h-full">
          <StageBackdrop />
          <polygon points="42,60 56,28 84,20 84,68" fill="url(#skyIsoLeft)" stroke="#64748B" strokeWidth="1.2" />
          <line x1="56" y1="28" x2="84" y2="68" stroke="#475569" strokeWidth="0.9" />
          <circle cx="132" cy="44" r="25" fill="url(#skySmoothSphere)" stroke="#F472B6" strokeWidth="1.3" filter="url(#skySoftGlow)" className="animate-[skyBlinkSmooth_2.4s_ease-in-out_infinite]" />
        </svg>
      );

    case 'reset_mesh':
      return (
        <svg viewBox="0 0 200 92" className="w-full h-full">
          <StageBackdrop />
          <polygon points="62,24 138,24 138,68 62,68" fill="url(#skyIsoLeft)" stroke="#9CA3AF" strokeWidth="1.4" />
          <g style={{ transformOrigin: '100px 46px' }} className="animate-[skyRewind_2.6s_linear_infinite]">
            <path d="M 70 46 A 30 30 0 1 1 82 70" fill="none" stroke="#FF8800" strokeWidth="2.4" strokeLinecap="round" filter="url(#skySoftGlow)" />
            <polygon points="64,48 70,38 76,48" fill="#FF8800" />
          </g>
        </svg>
      );
  }
};

export const LeftToolShowcase: React.FC<{
  toolId: LeftShowcaseToolId;
  top: number;
  left: number;
}> = ({ toolId, top, left }) => {
  const meta = LEFT_TOOL_SHOWCASE[toolId];
  if (!meta) return null;
  const clampedTop = Math.max(12, Math.min(top, typeof window !== 'undefined' ? window.innerHeight - 175 : top));

  return (
    <div
      role="tooltip"
      data-testid={`left-tool-showcase-${toolId}`}
      style={{ top: clampedTop, left }}
      className="fixed z-[95] w-60 pointer-events-none rounded-md bg-[#1D1E22]/98 border border-[#3E424B] shadow-[0_14px_34px_rgba(0,0,0,0.65)] overflow-hidden text-left font-sans animate-[skyFadeIn_150ms_ease-out]"
    >
      <style>{`
        @keyframes skyFadeIn { from { opacity: 0; transform: translateX(-5px) scale(0.98); } to { opacity: 1; transform: translateX(0) scale(1); } }
        @keyframes skyMarqueeSweep { 0%,15% { transform: scale(0.2); opacity: 0.2; } 55%,85% { transform: scale(1); opacity: 1; } 100% { transform: scale(1); opacity: 0; } }
        @keyframes skyMarqueeCursor { 0%,15% { transform: translate(-84px, -54px); } 55%,100% { transform: translate(0, 0); } }
        @keyframes skySelectHighlight { 0%,45% { opacity: 0.72; } 60%,90% { opacity: 1; filter: drop-shadow(0 0 6px rgba(122,167,233,0.65)); } 100% { opacity: 0.72; } }
        @keyframes skyCursorMove { 0%,20% { transform: translate(0, 0); } 55%,85% { transform: translate(36px, -4px); } 100% { transform: translate(0, 0); } }
        @keyframes skyRipple { 0%,45% { transform: scale(0.2); opacity: 0; } 55% { transform: scale(0.4); opacity: 0.9; } 85%,100% { transform: scale(1.35); opacity: 0; } }
        @keyframes skyGlideMove { 0%,15% { transform: translate(0, 0); } 55%,80% { transform: translate(26px, -7px); } 100% { transform: translate(0, 0); } }
        @keyframes skySpinSmooth { 0%,15% { transform: rotate(-16deg); } 55%,80% { transform: rotate(24deg); } 100% { transform: rotate(-16deg); } }
        @keyframes skyScaleCube { 0%,15% { transform: scale(0.84); } 55%,80% { transform: scale(1.12); } 100% { transform: scale(0.84); } }
        @keyframes skyDrawLine { 0%,10% { stroke-dashoffset: 140; } 60%,90% { stroke-dashoffset: 0; } 100% { stroke-dashoffset: 0; } }
        @keyframes skyPenTip { 0%,10% { transform: translate(-100px, 16px); opacity: 0; } 20% { opacity: 1; } 60%,90% { transform: translate(0, 0); opacity: 1; } 100% { opacity: 0; } }
        @keyframes skyMeasureSlide { 0%,15% { transform: translateX(-28px); } 60%,85% { transform: translateX(0); } 100% { transform: translateX(-28px); } }
        @keyframes skyPopCube { 0%,15% { transform: scale(0.25); opacity: 0; } 55%,85% { transform: scale(1); opacity: 1; } 100% { transform: scale(1); opacity: 0.95; } }
        @keyframes skyExtrudeGrow { 0%,15% { transform: scaleX(0.2); transform-origin: 96px 45px; } 55%,85% { transform: scaleX(1); transform-origin: 96px 45px; } 100% { transform: scaleX(0.2); transform-origin: 96px 45px; } }
        @keyframes skyInsetShrink { 0%,15% { transform: scale(1.22); } 55%,85% { transform: scale(0.82); } 100% { transform: scale(1.22); } }
        @keyframes skyLoopGlide { 0%,15% { transform: translateX(-26px); } 55%,85% { transform: translateX(18px); } 100% { transform: translateX(-26px); } }
        @keyframes skySubdivReveal { 0%,20% { opacity: 0.15; } 55%,85% { opacity: 1; } 100% { opacity: 0.15; } }
        @keyframes skyMirrorFlip { 0%,20% { transform: scaleX(0.15); opacity: 0.15; } 55%,85% { transform: scaleX(1); opacity: 1; } 100% { transform: scaleX(0.15); opacity: 0.15; } }
        @keyframes skyBlinkSmooth { 0%,100% { opacity: 0.55; } 50% { opacity: 1; } }
        @keyframes skyRewind { from { transform: rotate(360deg); } to { transform: rotate(0deg); } }
      `}</style>
      <div className="h-[92px] w-full bg-[#121316] border-b border-[#2C2F36] relative flex items-center justify-center">
        <ShowcaseAnimation toolId={toolId} />
      </div>
      <div className="px-3 py-2 space-y-1">
        <div className="flex items-center justify-between gap-2">
          <span className="text-[11px] font-semibold text-white tracking-tight">{meta.title}</span>
          <kbd
            style={{ borderColor: meta.accent }}
            className="px-1.5 py-0.5 rounded bg-[#26282E] border text-[9px] font-mono text-[#E5E5E5] shrink-0"
          >
            {meta.shortcut}
          </kbd>
        </div>
        <p className="text-[10.5px] leading-snug text-[#C7CCD4]">{meta.summary}</p>
      </div>
    </div>
  );
};
