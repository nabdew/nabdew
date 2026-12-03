export interface ActionState {
  error?: string;
  success?: string;
}

export type FormAction = (state: ActionState, form: FormData) => Promise<ActionState>;
