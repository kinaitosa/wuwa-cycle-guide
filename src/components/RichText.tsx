import { Fragment } from 'react';

interface RichTextProps {
  text: string;
  accentClass?: string;
}

/**
 * `**강조**` 마크다운 구문을 별표 없이 강조 색상으로 렌더링한다.
 */
export function RichText({ text, accentClass = 'text-amber-200' }: RichTextProps) {
  if (!text) return null;
  const parts = text.split(/(\*\*[^*]+\*\*)/g);
  return (
    <>
      {parts.map((part, idx) => {
        if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
          return (
            <strong key={idx} className={`font-semibold ${accentClass}`}>
              {part.slice(2, -2)}
            </strong>
          );
        }
        return <Fragment key={idx}>{part.replace(/\*\*/g, '')}</Fragment>;
      })}
    </>
  );
}

export function stripMarkdownBold(text: string | undefined): string {
  if (!text) return '';
  return text.replace(/\*\*/g, '');
}
