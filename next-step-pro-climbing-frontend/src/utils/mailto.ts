/** An address a stranger typed, as a link: `a?bcc=b@c.pl` must not add recipients to the letter. */
export function mailtoHref(email: string): string {
  return `mailto:${encodeURIComponent(email).replace(/%40/g, '@')}`
}
