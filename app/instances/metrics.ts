import type { Gauge } from "../http/metrics.ts";
import type { Context } from "../kernel/context.ts";
import { reachabilityCounts } from "./instance_queries.ts";

/** The gauges for how reachable other instances are, as of `now`. */
export const instanceGauges = async (ctx: Context, now: Date): Promise<readonly Gauge[]> => {
    const instances = await reachabilityCounts(ctx, now);

    return [
        {
            name: "verso_instances_parked",
            help: "Instances that nothing is sent to until their wait ends.",
            samples: [{ value: instances.parked }],
        },
        {
            name: "verso_instances_unreachable",
            help: "Instances that couldn't be reached the last time Verso tried.",
            samples: [{ value: instances.unreachable }],
        },
    ];
};
