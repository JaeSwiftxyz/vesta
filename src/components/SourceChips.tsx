import { OutsideLink } from "./OutsideLink";

export function SourceChips({ sources }: { sources: string[] }) {
  return <div className="sources">Sources
    {sources.map((href, i) => {
      if (!URL.canParse(href) || !/^https?:\/\//i.test(href)) return null;
      return <OutsideLink key={href} href={href}>{i + 1}. {new URL(href).hostname}</OutsideLink>;
    })}
  </div>;
}
