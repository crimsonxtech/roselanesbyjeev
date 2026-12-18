import { redirect } from "next/navigation";

// A copied or newly opened quote link must never resolve as a client gallery.
export default function QuoteLink() {
  redirect("/#quote");
}
