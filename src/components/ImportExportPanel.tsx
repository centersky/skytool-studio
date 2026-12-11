import React, { useRef, useState } from 'react';
import {
  generateCodeWalkerYftXml,
  RageMaterialSpec,
  VehiclePartSpec,
  VehicleRigState,
  YftMetadataSummary,
} from '../utils/rageFormats';
import { createSampleUploadableYftBuffer } from '../utils/yftMeshParser';
import {
  Check,
  Code2,
  Copy,
  Download,
  FileCode,
  FolderUp,
  PackageCheck,
} from 'lucide-react';

interface ImportExportPanelProps {
  vehicleName: string;
  parts: VehiclePartSpec[];
  materials: Record<string, RageMaterialSpec>;
  rigState: VehicleRigState;
  lastImportedSummary: YftMetadataSummary | null;
  statusMessage: string | null;
  onUploadFiles: (files: FileList | File[]) => void;
  onTriggerExport: (format: 'glb' | 'obj' | 'yft_xml' | 'ytd_png') => void;
}

export const ImportExportPanel: React.FC<ImportExportPanelProps> = ({
  vehicleName,
  parts,
  materials,
  rigState,
  lastImportedSummary,
  statusMessage,
  onUploadFiles,
  onTriggerExport,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [copiedXml, setCopiedXml] = useState(false);

  const xmlPreview = React.useMemo(
    () => generateCodeWalkerYftXml(vehicleName, parts, materials, rigState),
    [vehicleName, parts, materials, rigState]
  );

  const handleCopyXml = () => {
    navigator.clipboard?.writeText(xmlPreview);
    setCopiedXml(true);
    setTimeout(() => setCopiedXml(false), 1800);
  };

  const handleSimulateYftUpload = (sampleName: string) => {
    const buffer = createSampleUploadableYftBuffer(sampleName);
    const file = new File([buffer], `${sampleName}.yft`, {
      type: 'application/octet-stream',
    });
    onUploadFiles([file]);
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-3.5 items-start">
      {/* Left Column: Multi-File Upload (.YFT + .YTD + .OBJ + .GLB) & RSC7 Inspector (4 cols) */}
      <div className="lg:col-span-4 bg-[#0B0D11] border border-slate-800/80 rounded-lg p-3 space-y-2">
        <div className="flex items-center justify-between">
          <span className="text-xs font-semibold text-slate-200 flex items-center gap-1.5">
            <FolderUp className="w-3.5 h-3.5 text-amber-400" />
            Import GTA V (.YFT + .YTD) or 3D Model
          </span>
          <span className="text-[10px] font-mono text-slate-400">Multi-File Supported</span>
        </div>

        <div
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => {
            e.preventDefault();
            if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
              onUploadFiles(e.dataTransfer.files);
            }
          }}
          className="border border-dashed border-slate-700 hover:border-amber-500/60 rounded-lg p-2.5 text-center bg-slate-900/50 transition-colors space-y-2"
        >
          <p className="text-[11px] text-slate-300">
            Select or drop <code className="text-amber-400">*_hi.yft</code> +{' '}
            <code className="text-cyan-400">*.ytd</code> together, or{' '}
            <code className="text-slate-200">.yft.xml / .obj / .glb</code>
          </p>
          <div className="flex flex-wrap items-center justify-center gap-1.5">
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="px-2.5 py-1 text-xs font-semibold bg-amber-500 hover:bg-amber-400 text-slate-950 rounded transition-colors whitespace-nowrap"
            >
              Upload .YFT & .YTD Files
            </button>
            <button
              type="button"
              onClick={() => handleSimulateYftUpload('kodiaqpz_hi')}
              className="px-2 py-1 text-[11px] font-mono bg-cyan-500/15 hover:bg-cyan-500/25 text-cyan-300 border border-cyan-500/40 rounded transition-colors whitespace-nowrap"
            >
              Load kodiaqpz_hi.yft
            </button>
            <button
              type="button"
              onClick={() => handleSimulateYftUpload('zentorno_hi')}
              className="px-2 py-1 text-[11px] font-mono bg-slate-800 hover:bg-slate-700 text-slate-200 rounded transition-colors whitespace-nowrap"
            >
              Load zentorno_hi.yft
            </button>
          </div>
          <input
            ref={fileInputRef}
            type="file"
            multiple
            data-testid="global-yft-file-input"
            accept=".yft,.ydr,.xml,.ytd,.dds,.obj,.glb,.gltf,.png,.jpg,.jpeg,.webp,.meta"
            className="hidden"
            onChange={(e) => {
              if (e.target.files && e.target.files.length > 0) {
                onUploadFiles(e.target.files);
              }
              e.target.value = '';
            }}
          />
        </div>

        {lastImportedSummary ? (
          <div className="bg-slate-900/90 border border-amber-500/40 rounded p-2 text-[11px] font-mono space-y-1">
            <div className="flex justify-between text-slate-100 font-semibold">
              <span className="truncate max-w-[170px] text-amber-300">
                Loaded: {lastImportedSummary.filename}
              </span>
              <span className="text-cyan-400">{lastImportedSummary.magicHeader}</span>
            </div>
            <div className="flex justify-between text-slate-400">
              <span>LOD0: {lastImportedSummary.lodHighVerts.toLocaleString()} verts</span>
              <span>Bones: {lastImportedSummary.boneCount}</span>
              <span>Mass: {lastImportedSummary.massKg}kg</span>
            </div>
          </div>
        ) : (
          <div className="bg-slate-900/60 border border-slate-800/80 rounded p-2 text-[11px] font-mono text-slate-400 flex justify-between">
            <span>Active Archive: {vehicleName}</span>
            <span>RSC7 v162 · {parts.length} Bones</span>
          </div>
        )}
      </div>

      {/* Middle Column: Multi-Format Export Actions (4 cols) */}
      <div className="lg:col-span-4 bg-[#0B0D11] border border-slate-800/80 rounded-lg p-3 space-y-2">
        <div className="flex items-center justify-between">
          <span className="text-xs font-semibold text-slate-200 flex items-center gap-1.5">
            <PackageCheck className="w-3.5 h-3.5 text-cyan-400" />
            Export Modding Package
          </span>
          <span className="text-[10px] font-mono text-slate-400">CodeWalker / Blender / ZModeler3</span>
        </div>

        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => onTriggerExport('yft_xml')}
            className="flex flex-col items-start p-2 rounded border border-amber-500/40 bg-amber-500/10 hover:bg-amber-500/20 text-left transition-colors"
          >
            <span className="text-xs font-semibold text-amber-300 flex items-center gap-1">
              <FileCode className="w-3.5 h-3.5" />
              Export .YFT.XML
            </span>
            <span className="text-[10px] font-mono text-slate-400 mt-0.5">
              CodeWalker RAGE Frag
            </span>
          </button>

          <button
            type="button"
            onClick={() => onTriggerExport('glb')}
            className="flex flex-col items-start p-2 rounded border border-cyan-500/40 bg-cyan-500/10 hover:bg-cyan-500/20 text-left transition-colors"
          >
            <span className="text-xs font-semibold text-cyan-300 flex items-center gap-1">
              <Download className="w-3.5 h-3.5" />
              Export .GLB (3D)
            </span>
            <span className="text-[10px] font-mono text-slate-400 mt-0.5">
              glTF 2.0 for Blender
            </span>
          </button>

          <button
            type="button"
            onClick={() => onTriggerExport('obj')}
            className="flex flex-col items-start p-2 rounded border border-slate-700 bg-slate-900 hover:bg-slate-800 text-left transition-colors"
          >
            <span className="text-xs font-semibold text-slate-200 flex items-center gap-1">
              <Download className="w-3.5 h-3.5 text-slate-400" />
              Export .OBJ + .MTL
            </span>
            <span className="text-[10px] font-mono text-slate-400 mt-0.5">
              ZModeler3 / Mesh + UV
            </span>
          </button>

          <button
            type="button"
            onClick={() => onTriggerExport('ytd_png')}
            className="flex flex-col items-start p-2 rounded border border-slate-700 bg-slate-900 hover:bg-slate-800 text-left transition-colors"
          >
            <span className="text-xs font-semibold text-slate-200 flex items-center gap-1">
              <Download className="w-3.5 h-3.5 text-slate-400" />
              Export .YTD Livery
            </span>
            <span className="text-[10px] font-mono text-slate-400 mt-0.5">
              1024x1024 Texture PNG
            </span>
          </button>
        </div>

        {statusMessage && (
          <div className="px-2.5 py-1 rounded bg-emerald-500/15 border border-emerald-500/40 text-emerald-300 text-[11px] font-mono truncate">
            {statusMessage}
          </div>
        )}
      </div>

      {/* Right Column: Live CodeWalker .YFT.XML Structure Inspector (4 cols) */}
      <div className="lg:col-span-4 bg-[#0B0D11] border border-slate-800/80 rounded-lg p-3 space-y-2">
        <div className="flex items-center justify-between">
          <span className="text-xs font-semibold text-slate-200 flex items-center gap-1.5">
            <Code2 className="w-3.5 h-3.5 text-amber-400" />
            Live CodeWalker RAGE XML Definition
          </span>
          <button
            type="button"
            onClick={handleCopyXml}
            className="px-2 py-0.5 text-[11px] font-mono bg-slate-900 hover:bg-slate-800 text-slate-300 border border-slate-700 rounded flex items-center gap-1 transition-colors"
          >
            {copiedXml ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
            {copiedXml ? 'Copied' : 'Copy XML'}
          </button>
        </div>

        <pre className="w-full h-[142px] overflow-auto bg-slate-950 border border-slate-800/90 rounded p-2 text-[10px] font-mono text-slate-300 leading-relaxed select-all">
          {xmlPreview}
        </pre>
      </div>
    </div>
  );
};
