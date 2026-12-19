import * as React from "react";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";

type ConfirmOptions = {
  title: string;
  description?: React.ReactNode;
  confirmLabel?: string;
  cancelLabel?: string;
  /** Pinta el botón de confirmar en rojo para acciones destructivas (eliminar, anular, etc). */
  destructive?: boolean;
};

type PromptOptions = {
  title: string;
  description?: React.ReactNode;
  placeholder?: string;
  defaultValue?: string;
  confirmLabel?: string;
  cancelLabel?: string;
  /** Si es false (default), no se puede confirmar con el campo vacío. */
  optional?: boolean;
};

type PendingConfirm = { kind: "confirm"; options: ConfirmOptions; resolve: (v: boolean) => void };
type PendingPrompt = {
  kind: "prompt";
  options: PromptOptions;
  resolve: (v: string | null) => void;
};
type Pending = PendingConfirm | PendingPrompt;

type ConfirmDialogContextValue = {
  /** Reemplaza window.confirm: resuelve true/false según la elección del usuario. */
  confirm: (options: ConfirmOptions) => Promise<boolean>;
  /** Reemplaza window.prompt: resuelve el texto ingresado o null si se cancela. */
  promptDialog: (options: PromptOptions) => Promise<string | null>;
};

const ConfirmDialogContext = React.createContext<ConfirmDialogContextValue | null>(null);

export function ConfirmDialogProvider({ children }: { children: React.ReactNode }) {
  const [pending, setPending] = React.useState<Pending | null>(null);
  const [value, setValue] = React.useState("");

  const confirm = React.useCallback<ConfirmDialogContextValue["confirm"]>((options) => {
    return new Promise<boolean>((resolve) => {
      setPending({ kind: "confirm", options, resolve });
    });
  }, []);

  const promptDialog = React.useCallback<ConfirmDialogContextValue["promptDialog"]>((options) => {
    setValue(options.defaultValue ?? "");
    return new Promise<string | null>((resolve) => {
      setPending({ kind: "prompt", options, resolve });
    });
  }, []);

  const settle = React.useCallback(
    (result: boolean | string | null) => {
      if (!pending) return;
      if (pending.kind === "confirm") pending.resolve(Boolean(result));
      else pending.resolve(result as string | null);
      setPending(null);
    },
    [pending],
  );

  const canSubmitPrompt =
    pending?.kind === "prompt" && (pending.options.optional || value.trim().length > 0);

  return (
    <ConfirmDialogContext.Provider value={{ confirm, promptDialog }}>
      {children}
      <AlertDialog
        open={pending != null}
        onOpenChange={(open) => {
          if (!open) settle(pending?.kind === "confirm" ? false : null);
        }}
      >
        <AlertDialogContent>
          {pending && (
            <>
              <AlertDialogHeader>
                <AlertDialogTitle>{pending.options.title}</AlertDialogTitle>
                {pending.options.description && (
                  <AlertDialogDescription>{pending.options.description}</AlertDialogDescription>
                )}
              </AlertDialogHeader>
              {pending.kind === "prompt" && (
                <Input
                  autoFocus
                  value={value}
                  placeholder={pending.options.placeholder}
                  onChange={(e) => setValue(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && canSubmitPrompt) settle(value);
                  }}
                />
              )}
              <AlertDialogFooter>
                <AlertDialogCancel
                  onClick={() => settle(pending.kind === "confirm" ? false : null)}
                >
                  {pending.options.cancelLabel ?? "Cancelar"}
                </AlertDialogCancel>
                <AlertDialogAction
                  disabled={pending.kind === "prompt" && !canSubmitPrompt}
                  className={cn(
                    pending.kind === "confirm" &&
                      pending.options.destructive &&
                      "bg-destructive text-destructive-foreground hover:bg-destructive/90",
                  )}
                  onClick={() => settle(pending.kind === "confirm" ? true : value)}
                >
                  {pending.options.confirmLabel ?? "Confirmar"}
                </AlertDialogAction>
              </AlertDialogFooter>
            </>
          )}
        </AlertDialogContent>
      </AlertDialog>
    </ConfirmDialogContext.Provider>
  );
}

/** Reemplazo de window.confirm/window.prompt con el look & feel de la app. */
export function useConfirmDialog() {
  const ctx = React.useContext(ConfirmDialogContext);
  if (!ctx) {
    throw new Error("useConfirmDialog debe usarse dentro de <ConfirmDialogProvider>");
  }
  return ctx;
}
