import {
  forwardRef,
  useId,
  useImperativeHandle,
  useRef,
  type TextareaHTMLAttributes,
} from "react";
import { MicButton } from "@/components/voice/MicButton";
import { TextareaDictationOverlay } from "@/components/voice/TextareaDictationOverlay";
import { VoiceFieldFrame } from "@/components/voice/VoiceFieldFrame";
import { cn } from "@/lib/utils";

type Props = TextareaHTMLAttributes<HTMLTextAreaElement> & {
  value: string;
  onValueChange: (value: string) => void;
  /** Stable id for dictation session ownership */
  fieldId?: string;
};

export const VoiceTextarea = forwardRef<HTMLTextAreaElement, Props>(
  function VoiceTextarea(
    { value, onValueChange, fieldId, className, onChange, ...rest },
    ref,
  ) {
    const innerRef = useRef<HTMLTextAreaElement>(null);
    useImperativeHandle(ref, () => innerRef.current as HTMLTextAreaElement);
    const autoId = useId();
    const id = fieldId ?? autoId;

    return (
      <VoiceFieldFrame
        fieldId={id}
        overlay={
          <TextareaDictationOverlay fieldId={id} textareaRef={innerRef} />
        }
        mic={
          <MicButton
            fieldId={id}
            target={{
              kind: "textarea",
              getEl: () => innerRef.current,
              getValue: () => value,
              setValue: onValueChange,
            }}
          />
        }
      >
        <textarea
          ref={innerRef}
          value={value}
          onChange={(e) => {
            onValueChange(e.target.value);
            onChange?.(e);
          }}
          className={cn("pr-10", className)}
          {...rest}
        />
      </VoiceFieldFrame>
    );
  },
);
