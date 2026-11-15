"use client";
import { Check } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useAction } from "@/lib/use-action";
import { requestSuggested } from "../actions";

export function RequestButton({ productId, requested }: { productId: string; requested: boolean }) {
  const { run, pending } = useAction(requestSuggested);
  if (requested) {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full bg-leaf-50 px-3 py-1.5 text-[13px] font-medium text-leaf">
        <Check className="size-4" /> Requested
      </span>
    );
  }
  return (
    <Button variant="butter" pending={pending} onClick={() => run({ productId }, { success: "Request sent. The bakery will add it to your list." })}>
      Add to my list
    </Button>
  );
}
