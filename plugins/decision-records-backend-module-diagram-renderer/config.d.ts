export interface Config {
  decisionRecords?: {
    diagrams?: {
      /**
       * Use a public renderer such as kroki.io or plantuml.com. Diagram source then leaves your network
       * (default: false).
       */
      allowPublicRenderer?: boolean;
      /** The servers that draw diagrams; the first that knows a diagram's type draws it. */
      renderers?: Array<{
        /** `kroki` or `plantuml` */
        id: string;
        url: string;
      }>;
    };
  };
}
