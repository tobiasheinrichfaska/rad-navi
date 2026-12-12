/**
 * A text made safe to put into a regular expression: every character that means something there is
 * escaped (backslash, `$`, `^`, brackets, quantifiers, `|`, `/` and `-` included), so a variable never
 * changes the shape of the pattern. Use it for every `new RegExp` that contains a variable.
 */
export function escapeRegExp(text: string): string {
  return text.replace(/[\\^$.*+?()[\]{}|/-]/g, '\\$&');
}
