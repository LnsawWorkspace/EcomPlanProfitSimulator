
import { Entity_PlanParams } from "../../../domain/plan/Entity_PlanParams.js";
import { SimulationCore } from "../../../service/SimulationCore.js";
import Decimal from "../../../infrastructure/decimal.mjs";
self.onmessage = function (e) {
    const planParams = Entity_PlanParams.parse(e.data.planParams); // 接收主线程数据

    let saleStart = new Decimal(e.data.saleStart);
    if (saleStart.lte(0)) {
        saleStart = new Decimal(0);
    }
    // saleStep,最小0.01
    let saleStep = new Decimal(e.data.saleStep);
    if (saleStep.lt(0.0001)) {
        saleStep = new Decimal(0.0001);
    }
    // saleEnd,必须大于saleStart，
    let saleEnd = new Decimal(e.data.saleEnd);
    if (saleEnd.lt(saleStart)) {
        saleEnd = saleStart.plus(saleStep);
    }
    const results = [];
    const sc = new SimulationCore();
    const saleCount = saleEnd.minus(saleStart).dividedBy(saleStep).floor().plus(1).toNumber();
    const volumeCount = new Decimal(e.data.volumeEnd).minus(new Decimal(e.data.volumeStart)).dividedBy(new Decimal(e.data.volumeStep)).floor().plus(1).toNumber();
    const total = Math.max(1, saleCount * volumeCount);
    const reportEvery = Math.max(1, Math.floor(total / 50));
    let done = 0;
    console.log('%c  + start Simulation:', "color: green", performance.now());
    for (let salePoints = saleStart; salePoints.lte(saleEnd); salePoints = salePoints.plus(saleStep)) {
        if (salePoints.lte(0)) { continue; } // Sale 必须大于0
        for (let volumePoints = new Decimal(e.data.volumeStart); volumePoints.lte(new Decimal(e.data.volumeEnd)); volumePoints = volumePoints.plus(new Decimal(e.data.volumeStep))) {
            if (volumePoints.lte(0)) { continue; } // Volume 必须大于0
            planParams.modelPlanParamsSale.salePrice = salePoints;
            planParams.modelPlanParamsSale.payOrderQuantity = volumePoints;
            const result = sc.runSimulation(planParams);
            results.push(result.toSerializable());
            done += 1;
            if (done % reportEvery === 0) {
                self.postMessage({ type: 'progress', ratio: done / total });
            }
        }
    }
    console.log('%c  + end Simulation:', "color: green", performance.now());
    self.postMessage(results); // 将结果发送回主线程
};
