/**
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/.
 * Copyright (c) Infonomic Company Limited
 */

/**
 * Loads the `reflect-metadata` polyfill before any module that needs it.
 *
 * `@simplewebauthn/server` depends on `@peculiar/x509`, which depends on
 * `tsyringe`. `tsyringe` throws while it is being evaluated unless
 * `Reflect.getMetadata` already exists. `@simplewebauthn/server` imports the
 * polyfill itself, which is enough when Node loads the packages as separate
 * modules.
 *
 * It is not enough in a bundled production server. `reflect-metadata` is a
 * CommonJS package and `tsyringe` is an ES module. A bundler evaluates a
 * CommonJS import where the importing module's own code starts, after every
 * ES module that module imports. The polyfill therefore ran after `tsyringe`,
 * and the built server answered every request with an error.
 *
 * This module imports nothing else, so its code is the polyfill alone. The
 * passkey provider imports it before `@simplewebauthn/server`, and ES module
 * order then guarantees the polyfill runs first, bundled or not.
 *
 * `package.json` lists this file under `sideEffects`, so that a bundler does
 * not remove the import.
 */
import 'reflect-metadata'
