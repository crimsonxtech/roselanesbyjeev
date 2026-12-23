"use client";
import type { QuoteContent } from "@/lib/site-content";
import { Card, EditorShell, Row, TextField, useSectionEditor } from "./editor-kit";

export function QuoteEditor({ initial }: { initial: QuoteContent }) {
  const ed = useSectionEditor<QuoteContent>("quote", initial);
  const c = ed.value;
  const options = (key: "budgets" | "events" | "times" | "services" | "extras", label: string, rows = 5) => (
    <TextField
      label={label}
      multiline
      rows={rows}
      value={c[key].join("\n")}
      max={3030}
      onChange={(text) => ed.update({ [key]: text.split("\n") })}
    />
  );
  return (
    <EditorShell
      description="Customise the quote form visitors open on your website. Your inbox and existing requests stay unchanged."
      viewHref="/?quote=open"
      ed={ed}
    >
      <Card title="Form heading">
        <Row>
          <TextField label="Title" value={c.title} max={50} onChange={(title) => ed.update({ title })} />
          <TextField
            label="Subtitle"
            value={c.subtitle}
            max={100}
            onChange={(subtitle) => ed.update({ subtitle })}
          />
        </Row>
      </Card>
      <Card
        title="Choices"
        hint="One option per line, up to 30 per field. The website uses this order. Visitors can also enter custom events and services."
      >
        <Row>
          {options("budgets", "Budget ranges")}
          {options("times", "Times of day")}
        </Row>
        <Row>
          {options("events", "Event types", 9)}
          {options("services", "Services", 9)}
        </Row>
        {options("extras", "Add-ons (optional)", 3)}
      </Card>
      <Card title="Submit and confirmation">
        <Row>
          <TextField
            label="Generate button"
            value={c.generate}
            max={28}
            onChange={(generate) => ed.update({ generate })}
          />
          <TextField label="Send button" value={c.send} max={28} onChange={(send) => ed.update({ send })} />
        </Row>
        <TextField
          label="Message after sending"
          value={c.confirmation}
          max={400}
          multiline
          rows={3}
          onChange={(confirmation) => ed.update({ confirmation })}
        />
      </Card>
    </EditorShell>
  );
}
