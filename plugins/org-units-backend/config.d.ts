export interface Config {
  orgUnits?: {
    /** Units declared in app-config. They win over units created in the UI that have the same id. */
    units?: Array<{
      id: string;
      name: string;
      /** The id of the parent unit. */
      parent?: string;
      type: 'org' | 'sub-org' | 'team';
    }>;
  };
}
