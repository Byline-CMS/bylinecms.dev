/**
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 *
 * Copyright (c) Infonomic Company Limited
 */

/**
 * Whether `storagePath` stays inside the storage root it is resolved against.
 *
 * A stored file's path is a provider key, relative to the provider's root. It
 * is persisted with the document and later handed back to the provider, so it
 * must not be able to climb out of that root. This check refuses a parent
 * segment (`..`), written with either separator, and a NUL character.
 *
 * It is deliberately narrow. Storage keys are otherwise free-form: an upload
 * hook may supply its own key, and existing installations hold keys this
 * function has never seen. The empty string is accepted because the editor's
 * pending-upload placeholder carries one.
 */
export function isContainedStoragePath(storagePath: string): boolean {
  if (storagePath.includes('\0')) return false
  return !storagePath.split(/[/\\]/).includes('..')
}
