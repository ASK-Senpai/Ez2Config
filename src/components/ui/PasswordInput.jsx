"use client";

import { useState } from "react";
import Input from "@/components/ui/Input";

export default function PasswordInput(props) {
  const [visible, setVisible] = useState(false);

  return (
    <div className="relative">
      <Input
        {...props}
        type={visible ? "text" : "password"}
        className="pr-16"
      />

      <button
        type="button"
        onClick={() => setVisible(!visible)}
        aria-label={visible ? "Hide password" : "Show password"}
        aria-pressed={visible}
        className="
          absolute right-3 bottom-0 h-11
          text-xs text-secondary
          hover:text-foreground transition-colors
        "
      >
        {visible ? "Hide" : "Show"}
      </button>
    </div>
  );
}