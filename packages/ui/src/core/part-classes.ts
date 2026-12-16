/**
 * Internal. The one function every `*.classes.ts` helper is built on: it
 * assembles the class attribute of one part from the component's contract and
 * its class map. Not exported from the package; each component exports the
 * shape that suits it (`buttonClasses({ intent })`, `modalClasses.backdrop`).
 *
 * It knows nothing about component props. Defaults, booleans, public option
 * values that differ from module keys, and state-derived classes are the
 * helper's job: it translates them into choices before calling this.
 *
 * The factory has no runtime imports.
 */
import type { ComponentContract, PartContract } from '../components/@types/contract.js'

/** A compiled class map. A class whose rules are all empty has no key. */
type ClassMap = Readonly<Record<string, string | undefined>>

/**
 * One choice per option of the part, by module class key, as the contract's
 * `modifiers` lists them. An option left out, or set to `false`, `null` or
 * `undefined`, adds nothing.
 */
type PartChoices<Part> = Part extends { readonly modifiers: infer Modifiers }
  ? { readonly [Option in keyof Modifiers]?: keyof Modifiers[Option] | false | null | undefined }
  : Readonly<Record<string, never>>

/**
 * Returns a function that builds the class attribute of one part: the part's
 * plain hook and the plain hook of each choice, then the generated classes for
 * the same, in the order the choices are given.
 *
 * A choice the contract documents but the stylesheet has no rule for keeps its
 * plain hook and adds no generated class. A choice the contract does not
 * document adds nothing.
 */
export function createPartClasses<const Contract extends ComponentContract>(
  contract: Contract,
  styles: ClassMap
) {
  const parts: Readonly<Record<string, PartContract>> = contract.parts

  return function partClasses<Part extends keyof Contract['parts'] & string>(
    part: Part,
    choices?: PartChoices<Contract['parts'][Part]>
  ): string {
    if (!Object.hasOwn(parts, part)) throw new Error(`${contract.name} has no part "${part}"`)
    const { plainClass, moduleClass, modifiers = {} } = parts[part]

    const hooks = [plainClass]
    const generated: string[] = []
    const add = (key: string | undefined) => {
      const name = key != null && Object.hasOwn(styles, key) ? styles[key] : undefined
      if (name) generated.push(name)
    }

    add(moduleClass)
    for (const [option, key] of Object.entries<unknown>(choices ?? {})) {
      if (typeof key !== 'string' || !Object.hasOwn(modifiers, option)) continue
      if (!Object.hasOwn(modifiers[option], key)) continue
      hooks.push(modifiers[option][key])
      add(key)
    }
    return [...hooks, ...generated].join(' ')
  }
}
