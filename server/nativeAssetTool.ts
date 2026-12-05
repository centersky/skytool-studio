import { existsSync } from 'node:fs';
import { spawn } from 'node:child_process';
import path from 'node:path';

export const nativeAssetTool = path.resolve(process.env.ASSET_EXPORT_CLI || '.local/asset-export-cli/AssetExportCli.dll');
const localDotnet = path.resolve('.local/dotnet/dotnet.exe');
const dotnet = process.env.DOTNET_EXECUTABLE || (process.platform === 'win32' && existsSync(localDotnet) ? localDotnet : 'dotnet');

export function runNativeAssetTool(job: string, report: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const child = spawn(dotnet, [nativeAssetTool, job, report], { windowsHide: true, stdio: ['ignore', 'ignore', 'pipe'], env: { ...process.env, DOTNET_CLI_TELEMETRY_OPTOUT: '1' } });
    let errors = '';
    const timeout = setTimeout(() => { child.kill(); reject(new Error('CodeWalker validation timed out. No export was produced.')); }, 120000);
    child.stderr.on('data', (chunk) => { if (errors.length < 8000) errors += String(chunk); });
    child.on('error', (error) => { clearTimeout(timeout); reject(new Error(`Native asset tool unavailable: ${error.message}`)); });
    child.on('exit', (code) => { clearTimeout(timeout); code === 0 ? resolve() : reject(new Error(`CodeWalker rejected the export: ${errors.trim() || `exit ${code}`}`)); });
  });
}
