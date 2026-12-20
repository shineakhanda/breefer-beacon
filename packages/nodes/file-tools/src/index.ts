import {
  appendFileSync,
  existsSync,
  mkdirSync,
  readFileSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { dirname, isAbsolute, relative, resolve, sep } from 'node:path';
import { BeaconError, interpolateTemplate } from '@breefer/core';
import { defineNode, type NodeDefinition } from '@breefer/sdk';

export interface FileNodeOptions {
  baseDir?: string;
}

function resolveRoot(options: FileNodeOptions): string {
  const configured = options.baseDir ?? process.env['BREEFER_FILES_DIR'] ?? './data/files';
  return resolve(configured);
}

function resolveSafePath(rawPath: string, root: string): string {
  const trimmed = rawPath.trim();
  if (!trimmed) {
    throw new BeaconError({
      code: 'FILE_PATH_REQUIRED',
      category: 'validation',
      message: 'A relative file path is required.',
      fixHint: 'Provide a path inside the workflow files directory, such as "reports/daily.json".',
    });
  }
  if (trimmed.includes('\0') || isAbsolute(trimmed) || /^[A-Za-z]:/.test(trimmed)) {
    throw new BeaconError({
      code: 'FILE_PATH_INVALID',
      category: 'validation',
      message: 'File paths must be relative to the workflow files directory.',
      fixHint:
        'Remove the drive prefix or leading slash and use a relative path like "exports/report.csv".',
    });
  }
  const candidate = resolve(root, trimmed);
  const rel = relative(root, candidate);
  if (candidate === root || rel.startsWith('..') || isAbsolute(rel) || rel.startsWith(sep)) {
    throw new BeaconError({
      code: 'FILE_PATH_OUTSIDE_ROOT',
      category: 'policy_denied',
      message: 'File access outside the configured BREEFER_FILES_DIR root was blocked.',
      fixHint: 'Use a relative path that stays inside the workflow files directory.',
      details: { path: trimmed },
    });
  }
  return candidate;
}

export function createFileReadNode(options: FileNodeOptions = {}): NodeDefinition {
  return defineNode({
    id: 'breefer.fileRead',
    name: 'Read File',
    version: '1.0.0',
    category: 'Files',
    icon: 'file-down',
    description:
      'Reads a UTF-8 or Base64 file from the sandboxed workflow files directory (BREEFER_FILES_DIR).',
    inputs: [{ name: 'main', type: 'json' }],
    outputs: [
      { name: 'main', type: 'json', description: 'Input with file content and byte size.' },
    ],
    parameters: [
      {
        name: 'path',
        label: 'Relative File Path',
        type: 'string',
        required: true,
        defaultValue: 'reports/daily.json',
        ui: {
          supportsTemplates: true,
          helpText: 'Resolved inside BREEFER_FILES_DIR; traversal is blocked.',
        },
      },
      {
        name: 'encoding',
        label: 'Read Encoding',
        type: 'select',
        required: false,
        defaultValue: 'utf8',
        options: [
          { label: 'UTF-8 text', value: 'utf8' },
          { label: 'Base64', value: 'base64' },
        ],
      },
      {
        name: 'maxBytes',
        label: 'Max File Size (bytes)',
        type: 'number',
        required: false,
        defaultValue: 1_000_000,
        validation: { min: 1, max: 10_000_000 },
      },
    ],
    credentials: [],
    examples: [
      {
        name: 'Read Report JSON',
        workflow: {
          nodes: [
            {
              id: 'read-1',
              type: 'breefer.fileRead',
              name: 'Read File',
              position: { x: 260, y: 120 },
              parameters: { path: 'reports/daily.json', encoding: 'utf8' },
            },
          ],
          edges: [],
        },
      },
    ],
    async execute(context) {
      const root = resolveRoot(options);
      const rawPath =
        typeof context.parameters['path'] === 'string' ? context.parameters['path'] : '';
      const templatedPath = interpolateTemplate(rawPath, { input: context.input });
      const filePath = resolveSafePath(templatedPath, root);
      const encoding = context.parameters['encoding'] === 'base64' ? 'base64' : 'utf8';
      const maxBytesRaw = Number(context.parameters['maxBytes'] ?? 1_000_000);
      const maxBytes = Number.isFinite(maxBytesRaw)
        ? Math.max(1, Math.min(10_000_000, Math.trunc(maxBytesRaw)))
        : 1_000_000;

      if (!existsSync(filePath)) {
        throw new BeaconError({
          code: 'FILE_NOT_FOUND',
          category: 'not_found',
          message: `File "${templatedPath}" was not found.`,
          fixHint: 'Check the path relative to BREEFER_FILES_DIR or write the file first.',
          details: { path: templatedPath },
        });
      }
      const stats = statSync(filePath);
      if (!stats.isFile()) {
        throw new BeaconError({
          code: 'FILE_NOT_REGULAR',
          category: 'validation',
          message: `Path "${templatedPath}" is not a regular file.`,
          fixHint: 'Point the node at an existing file, not a directory.',
        });
      }
      if (stats.size > maxBytes) {
        throw new BeaconError({
          code: 'FILE_TOO_LARGE',
          category: 'validation',
          message: `File "${templatedPath}" is ${stats.size} bytes, above the ${maxBytes} byte limit.`,
          fixHint: 'Increase maxBytes (up to 10 MB) or read a smaller file.',
        });
      }
      const buffer = readFileSync(filePath);
      const content = buffer.toString(encoding === 'base64' ? 'base64' : 'utf8');
      context.reportProgress(100, `Read ${buffer.length} bytes`);
      return {
        port: 'main',
        data: {
          ...context.input,
          path: templatedPath,
          content,
          bytes: buffer.length,
          encoding,
        },
      };
    },
  });
}

export function createFileWriteNode(options: FileNodeOptions = {}): NodeDefinition {
  return defineNode({
    id: 'breefer.fileWrite',
    name: 'Write File',
    version: '1.0.0',
    category: 'Files',
    icon: 'file-up',
    description:
      'Writes or appends UTF-8/Base64 content inside the sandboxed workflow files directory.',
    inputs: [{ name: 'main', type: 'json' }],
    outputs: [{ name: 'main', type: 'json', description: 'Input with written file metadata.' }],
    parameters: [
      {
        name: 'path',
        label: 'Relative File Path',
        type: 'string',
        required: true,
        defaultValue: 'reports/daily.json',
        ui: {
          supportsTemplates: true,
          helpText: 'Resolved inside BREEFER_FILES_DIR; traversal is blocked.',
        },
      },
      {
        name: 'content',
        label: 'Content',
        type: 'textarea',
        required: true,
        defaultValue: '{{input}}',
        ui: { rows: 5, supportsTemplates: true },
      },
      {
        name: 'encoding',
        label: 'Content Encoding',
        type: 'select',
        required: false,
        defaultValue: 'utf8',
        options: [
          { label: 'UTF-8 text', value: 'utf8' },
          { label: 'Base64', value: 'base64' },
        ],
      },
      {
        name: 'append',
        label: 'Append To Existing File',
        type: 'boolean',
        required: false,
        defaultValue: false,
      },
      {
        name: 'createDirectories',
        label: 'Create Missing Directories',
        type: 'boolean',
        required: false,
        defaultValue: true,
      },
    ],
    credentials: [],
    examples: [
      {
        name: 'Write JSON Report',
        workflow: {
          nodes: [
            {
              id: 'write-1',
              type: 'breefer.fileWrite',
              name: 'Write Report',
              position: { x: 260, y: 120 },
              parameters: { path: 'reports/daily.json', content: '{{input}}' },
            },
          ],
          edges: [],
        },
      },
    ],
    async execute(context) {
      const root = resolveRoot(options);
      const rawPath =
        typeof context.parameters['path'] === 'string' ? context.parameters['path'] : '';
      const templatedPath = interpolateTemplate(rawPath, { input: context.input });
      const filePath = resolveSafePath(templatedPath, root);
      const contentTemplate =
        typeof context.parameters['content'] === 'string' ? context.parameters['content'] : '';
      const content = interpolateTemplate(contentTemplate, { input: context.input });
      const encoding = context.parameters['encoding'] === 'base64' ? 'base64' : 'utf8';
      const append = context.parameters['append'] === true;
      const createDirectories = context.parameters['createDirectories'] !== false;
      const buffer = Buffer.from(content, encoding === 'base64' ? 'base64' : 'utf8');
      if (buffer.length > 5_000_000) {
        throw new BeaconError({
          code: 'FILE_CONTENT_TOO_LARGE',
          category: 'validation',
          message: `Content is ${buffer.length} bytes, above the 5 MB write limit.`,
          fixHint: 'Write smaller chunks or use an external object store.',
        });
      }
      const parent = dirname(filePath);
      if (!existsSync(parent)) {
        if (!createDirectories) {
          throw new BeaconError({
            code: 'FILE_DIRECTORY_MISSING',
            category: 'not_found',
            message: `Directory for "${templatedPath}" does not exist.`,
            fixHint: 'Enable createDirectories or create the directory first.',
          });
        }
        mkdirSync(parent, { recursive: true });
      }
      if (existsSync(filePath) && statSync(filePath).isDirectory()) {
        throw new BeaconError({
          code: 'FILE_TARGET_IS_DIRECTORY',
          category: 'validation',
          message: `Path "${templatedPath}" is a directory.`,
          fixHint: 'Provide a file name inside the directory.',
        });
      }

      if (append) appendFileSync(filePath, buffer);
      else writeFileSync(filePath, buffer);
      context.reportProgress(100, `${append ? 'Appended' : 'Wrote'} ${buffer.length} bytes`);
      return {
        port: 'main',
        data: {
          ...context.input,
          written: true,
          file: {
            path: templatedPath,
            bytes: buffer.length,
            encoding,
            appended: append,
          },
        },
      };
    },
  });
}

export const fileReadNode = createFileReadNode();
export const fileWriteNode = createFileWriteNode();
export const fileToolNodes: readonly NodeDefinition[] = [fileReadNode, fileWriteNode];
