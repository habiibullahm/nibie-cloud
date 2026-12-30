"use client";

import { useEffect, useRef, useState } from "react";
import { PRODUCT_GROUPS, ProductMark, Wordmark, productsInGroup } from "@nibie/ui";

type Props = {
  links: ReadonlyArray<{ label: string; href: string }>;
  pages: string;
  products: string;
  empty: string;
};

const catalog = PRODUCT_GROUPS.flatMap(productsInGroup);
const row = "flex min-h-11 items-center gap-3 rounded-lg px-3 text-sm hover:bg-sand";

export function SiteSearch({ links, pages, products, empty }: Props) {
  const root = useRef<HTMLDivElement>(null);
  const [query, setQuery] = useState("");

  useEffect(() => {
    const dialog = root.current?.closest("dialog");
    const input = dialog?.querySelector("input");
    if (!dialog || !input) return;
    const events = new AbortController();
    const { signal } = events;
    input.addEventListener("keydown", (event) => {
      if (event.key === "Escape" && !event.isComposing) {
        event.preventDefault();
        dialog.close();
      }
    }, { signal });
    input.addEventListener("input", () => setQuery(input.value), { signal });
    dialog.addEventListener("close", () => {
      input.value = "";
      setQuery("");
    }, { signal });
    document.addEventListener("keydown", (event) => {
      if (event.defaultPrevented || event.isComposing || event.altKey || event.shiftKey) return;
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        if (!dialog.open) dialog.showModal();
        input.select();
      } else if (event.target === input && event.key === "Enter") {
        event.preventDefault();
        dialog.querySelector<HTMLAnchorElement>("a[href]")?.click();
      }
    }, { signal });
    const trigger = document.querySelector<HTMLButtonElement>(`button[aria-controls="${dialog.id}"]`);
    const hint = trigger?.querySelector("kbd");
    if (hint && !/Mac|iPhone|iPad/.test(navigator.platform)) hint.textContent = "Ctrl K";
    if (trigger && !("commandForElement" in HTMLButtonElement.prototype)) {
      trigger.addEventListener("click", () => dialog.showModal(), { signal });
    }
    return () => events.abort();
  }, []);

  const term = query.toLowerCase().replace(/\s/g, "");
  const match = (text: string) => text.toLowerCase().replace(/\s/g, "").includes(term);
  const results = links.filter((link) => match(link.label));
  const matches = catalog.filter((product) => product.url && match(product.fullName));
  return (
    <div ref={root} className="px-2 pb-2" onClick={(event) => {
      if (event.target instanceof Element && event.target.closest("a")) root.current?.closest("dialog")?.close();
    }}>
      {results.length > 0 && (
        <section>
          <h2 className="px-3 pt-3 pb-1 text-sm text-ink-3">{pages}</h2>
          {results.map(({ href, label }) => <a key={href} className={row} href={href}>{label}</a>)}
        </section>
      )}
      {matches.length > 0 && (
        <section>
          <h2 className="px-3 pt-3 pb-1 text-sm text-ink-3">{products}</h2>
          {matches.map(({ id, url }) => (
            <a key={id} className={row} href={url!}>
              <ProductMark product={id} size={19} />
              <Wordmark product={id} size="md" />
            </a>
          ))}
        </section>
      )}
      <p role="status" className="empty:hidden p-3 text-sm text-ink-2">
        {!results.length && !matches.length ? empty : null}
      </p>
    </div>
  );
}
