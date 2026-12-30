declare module "@kobalab/majiang-core" {
  class Shoupai {
    static fromString(s: string): Shoupai;
  }
  const core: {
    Shoupai: typeof Shoupai;
    Util: {
      hule_param(p: Record<string, unknown>): unknown;
      hule(
        s: Shoupai,
        ron: string | null,
        p: unknown,
      ):
        | undefined
        | {
            defen: number;
            fu: number;
            fanshu: number;
            damanguan: number;
            hupai: { name: string; fanshu: string | number }[];
            fenpei: number[];
          };
      tingpai(s: Shoupai): string[];
      xiangting(s: Shoupai): number;
    };
  };
  export default core;
}
