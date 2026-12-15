import React from 'react';
import { FormattedNode, parseFormattedText } from '../utils/formattedText';

interface FormattedTextProps {
  text: string;
  className?: string;
}

function renderNodes(nodes: FormattedNode[], keyPrefix = 'fmt'): React.ReactNode[] {
  return nodes.map((node, idx) => {
    const key = `${keyPrefix}-${idx}`;
    if (node.type === 'text') {
      return <React.Fragment key={key}>{node.value}</React.Fragment>;
    }
    if (node.type === 'br') {
      return <br key={key} />;
    }

    const children = renderNodes(node.children, key);
    switch (node.tag) {
      case 'u':
        return (
          <u key={key} className="underline decoration-2 underline-offset-4">
            {children}
          </u>
        );
      case 'b':
        return (
          <strong key={key} className="font-bold">
            {children}
          </strong>
        );
      case 'i':
        return (
          <em key={key} className="italic">
            {children}
          </em>
        );
      case 's':
        return (
          <del key={key} className="line-through">
            {children}
          </del>
        );
      case 'sup':
        return (
          <sup key={key} className="text-[0.75em] align-super leading-none">
            {children}
          </sup>
        );
      case 'sub':
        return (
          <sub key={key} className="text-[0.75em] align-sub leading-none">
            {children}
          </sub>
        );
      case 'mark':
        return (
          <mark key={key} className="rounded-xs bg-amber-100 px-1 text-slate-900">
            {children}
          </mark>
        );
      case 'code':
        return (
          <code key={key} className="rounded-sm bg-slate-100 px-1 py-0.5 font-mono text-[0.9em]">
            {children}
          </code>
        );
    }
  });
}

export const FormattedText: React.FC<FormattedTextProps> = ({ text, className }) => {
  const nodes = React.useMemo(() => parseFormattedText(text), [text]);
  if (className) {
    return <span className={className}>{renderNodes(nodes)}</span>;
  }
  return <>{renderNodes(nodes)}</>;
};
