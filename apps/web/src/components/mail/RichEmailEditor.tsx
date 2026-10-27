import { useEffect, type ReactNode } from 'react';
import { EditorContent, useEditor } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import Link from '@tiptap/extension-link';
import Image from '@tiptap/extension-image';
import { Bold, Heading2, ImagePlus, Italic, Link2, List, ListOrdered, Redo2, Undo2 } from 'lucide-react';

type RichEmailEditorProps = {
  value: string;
  variableTokens: string[];
  onChange: (nextValue: string) => void;
};

function ToolbarButton({
  label,
  active,
  onClick,
  children,
}: {
  label: string;
  active?: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      title={label}
      onClick={onClick}
      className={`inline-flex h-8 w-8 items-center justify-center rounded-md border transition-colors ${
        active
          ? 'border-primary bg-primary/10 text-primary'
          : 'border-border text-text-secondary hover:border-primary/40 hover:text-text-primary'
      }`}
    >
      {children}
    </button>
  );
}

export function RichEmailEditor({ value, variableTokens, onChange }: RichEmailEditorProps) {
  const editor = useEditor({
    extensions: [
      StarterKit,
      Link.configure({
        openOnClick: false,
        autolink: true,
      }),
      Image.configure({
        inline: false,
      }),
    ],
    content: value || '<p></p>',
    onUpdate: ({ editor: nextEditor }) => {
      onChange(nextEditor.getHTML());
    },
    editorProps: {
      attributes: {
        class:
          'min-h-[320px] w-full rounded-b-lg border-x border-b border-border bg-surface px-4 py-3 text-sm text-text-primary focus:outline-none',
      },
    },
    immediatelyRender: false,
  });

  useEffect(() => {
    if (!editor) return;
    if (editor.getHTML() === value) return;
    editor.commands.setContent(value || '<p></p>', {
      emitUpdate: false,
    });
  }, [editor, value]);

  if (!editor) {
    return <div className="rounded-lg border border-border bg-surface p-4 text-sm text-text-secondary">Loading editor...</div>;
  }

  const addLink = () => {
    const currentHref = editor.getAttributes('link').href || '';
    const url = window.prompt('Enter link URL', currentHref);
    if (url === null) {
      return;
    }
    const trimmed = url.trim();
    if (!trimmed) {
      editor.chain().focus().unsetLink().run();
      return;
    }
    editor.chain().focus().extendMarkRange('link').setLink({ href: trimmed }).run();
  };

  const addImage = () => {
    const url = window.prompt('Enter image URL');
    if (!url) return;
    const trimmed = url.trim();
    if (!trimmed) return;
    editor.chain().focus().setImage({ src: trimmed }).run();
  };

  return (
    <div className="rounded-lg border border-border">
      <div className="flex flex-wrap items-center gap-2 rounded-t-lg border-b border-border bg-surface-muted/50 p-2">
        <ToolbarButton label="Undo" onClick={() => editor.chain().focus().undo().run()}>
          <Undo2 size={14} />
        </ToolbarButton>
        <ToolbarButton label="Redo" onClick={() => editor.chain().focus().redo().run()}>
          <Redo2 size={14} />
        </ToolbarButton>
        <ToolbarButton
          label="Heading"
          active={editor.isActive('heading', { level: 2 })}
          onClick={() => editor.chain().focus().toggleHeading({ level: 2 }).run()}
        >
          <Heading2 size={14} />
        </ToolbarButton>
        <ToolbarButton
          label="Bold"
          active={editor.isActive('bold')}
          onClick={() => editor.chain().focus().toggleBold().run()}
        >
          <Bold size={14} />
        </ToolbarButton>
        <ToolbarButton
          label="Italic"
          active={editor.isActive('italic')}
          onClick={() => editor.chain().focus().toggleItalic().run()}
        >
          <Italic size={14} />
        </ToolbarButton>
        <ToolbarButton label="Add Link" active={editor.isActive('link')} onClick={addLink}>
          <Link2 size={14} />
        </ToolbarButton>
        <ToolbarButton label="Bullet List" active={editor.isActive('bulletList')} onClick={() => editor.chain().focus().toggleBulletList().run()}>
          <List size={14} />
        </ToolbarButton>
        <ToolbarButton
          label="Ordered List"
          active={editor.isActive('orderedList')}
          onClick={() => editor.chain().focus().toggleOrderedList().run()}
        >
          <ListOrdered size={14} />
        </ToolbarButton>
        <ToolbarButton label="Add Image" onClick={addImage}>
          <ImagePlus size={14} />
        </ToolbarButton>
      </div>
      <EditorContent editor={editor} />
      {variableTokens.length > 0 && (
        <div className="flex flex-wrap gap-2 border-x border-b border-border bg-surface-muted/30 p-2">
          {variableTokens.map((token) => (
            <button
              key={token}
              type="button"
              onClick={() => editor.chain().focus().insertContent(`{{${token}}}`).run()}
              className="rounded-md border border-border bg-surface px-2 py-1 text-xs text-text-secondary transition-colors hover:border-primary/40 hover:text-text-primary"
            >
              {`{{${token}}}`}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
