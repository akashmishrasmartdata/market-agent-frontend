import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";

// The agent's replies are markdown (tables, lists). Raw HTML in them is not rendered.
export function Markdown({ text }: { text: string }) {
  return (
    <div className="space-y-2.5 text-sm leading-6 text-ink [&_a]:text-accent [&_a]:underline [&_code]:rounded [&_code]:bg-surface-2 [&_code]:px-1 [&_code]:font-mono [&_code]:text-[12px] [&_h1]:text-base [&_h1]:font-semibold [&_h2]:text-[15px] [&_h2]:font-semibold [&_h3]:font-semibold [&_li]:ml-5 [&_ol]:list-decimal [&_strong]:font-semibold [&_ul]:list-disc">
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        components={{
          table: ({ children }) => (
            <div className="table-wrap my-2 rounded-lg border border-line">
              <table className="w-full text-left text-[13px]">{children}</table>
            </div>
          ),
          thead: ({ children }) => <thead className="bg-surface-2 text-xs text-ink-2">{children}</thead>,
          th: ({ children }) => <th className="px-3 py-1.5 font-medium">{children}</th>,
          td: ({ children }) => <td className="num border-t border-line px-3 py-1.5">{children}</td>,
          a: ({ href, children }) => (
            <a href={href} target="_blank" rel="noreferrer noopener">
              {children}
            </a>
          ),
        }}
      >
        {text}
      </ReactMarkdown>
    </div>
  );
}
