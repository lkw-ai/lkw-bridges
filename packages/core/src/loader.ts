/**
 * Generic YAML config loader: read file, parse, expand ${ENV_VAR}, validate
 * against the bridge-specific Zod schema, return typed config.
 *
 * Centralized here so every bridge package gets identical error messages
 * and behavior.
 */
import fs from 'node:fs';
import path from 'node:path';
import yaml from 'js-yaml';
import type { z, ZodTypeAny } from 'zod';

import { expandEnvVars } from './config.js';

export function loadConfig<S extends ZodTypeAny>(configPath: string, schema: S): z.infer<S> {
  const absolute = path.resolve(configPath);
  const raw = fs.readFileSync(absolute, 'utf-8');
  const parsed = yaml.load(raw);
  const expanded = expandEnvVars(parsed);
  const result = schema.safeParse(expanded);
  if (!result.success) {
    throw new Error(
      `Config validation failed (${absolute}):\n${JSON.stringify(result.error.format(), null, 2)}`,
    );
  }
  return result.data;
}
