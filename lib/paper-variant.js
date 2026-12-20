/** The examination paper variant, independent of the student's identity. */
export function isPaperVariant(value) {
  return value === 'main' || value === 'atkt';
}
