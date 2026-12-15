/*
 * Checks for the values our scripts take from the command line and from the network, before they become a file path,
 * a process argument or an address. Each one throws a message that says what was expected.
 */
import { isAbsolute, relative, resolve } from 'node:path';

const unsafe = value =>
  typeof value !== 'string' || !value || value.includes('\0');

/** A folder given as an argument, made absolute. A value that starts with `-` could be read as an option. */
export function dirArg(value, fallback) {
  const given = value ?? fallback;
  if (unsafe(given) || given.startsWith('-'))
    throw new Error(`Give a folder path, not ${JSON.stringify(given)}.`);
  return resolve(given);
}

/**
 * A file given as an argument, made absolute, with the extension the caller reads. With `within`, the file must be
 * inside that folder, so a path that climbs out of it with `..` or points elsewhere is refused.
 */
export function fileArg(value, extension, within) {
  if (unsafe(value) || value.startsWith('-') || !value.endsWith(extension))
    throw new Error(
      `Give the path of a ${extension} file, not ${JSON.stringify(value)}.`,
    );
  if (!within) return resolve(value);
  const base = resolve(within);
  const file = resolve(base, value);
  const rel = relative(base, file);
  if (rel.startsWith('..') || isAbsolute(rel))
    throw new Error(`The file must be inside ${base}, not ${file}.`);
  return file;
}

/** A release version such as `0.9.4` or `1.58.0-next.2`, safe to put in a package spec or an address. */
export function releaseVersion(value) {
  if (
    typeof value !== 'string' ||
    !/^\d+\.\d+\.\d+(-[0-9A-Za-z.]+)?$/.test(value)
  )
    throw new Error(
      `Expected a version such as 1.2.3, got ${JSON.stringify(value)}.`,
    );
  return value;
}

/** The address of a server: http or https with a host, without a trailing slash. */
export function httpBase(value) {
  let url;
  try {
    url = new URL(value);
  } catch {
    url = undefined;
  }
  if (!url || !['http:', 'https:'].includes(url.protocol) || !url.host)
    throw new Error(
      `Give an http or https address, not ${JSON.stringify(value)}.`,
    );
  let end = value.length;
  while (value[end - 1] === '/') end -= 1;
  return value.slice(0, end);
}
