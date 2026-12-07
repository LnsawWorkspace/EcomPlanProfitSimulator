
import { Entity_PlanParams } from "../../../domain/plan/Entity_PlanParams.js";
import { SimulationCore } from "../../../service/SimulationCore.js";
import Decimal from "../../../infrastructure/decimal.mjs";
self.onmessage = function (e) {
    const planParams = Entity_PlanParams.parse(e.data.planParams); // 接收主线程数据

    let volumeStart = new Decimal(e.data.volumeStart);
    if (volumeStart.lte(0)) {
        volumeStart = new Decimal(0);
    }
    // volumeStep,最小1
    let volumeStep = new Decimal(e.data.volumeStep);
    if (volumeStep.lt(1)) {
        volumeStep = new Decimal(1);
    }
    // volumeEnd,必须大于volumeStart，
    let volumeEnd = new Decimal(e.data.volumeEnd);
    if (volumeEnd.lt(volumeStart)) {
        volumeEnd = volumeStart.plus(volumeStep);
    }
    const results = [];
    const sc = new SimulationCore();
    const roiStartDec = new Decimal(e.data.roiStart);
    const roiEndDec = new Decimal(e.data.roiEnd);
    const roiStepDec = new Decimal(e.data.roiStep);
    const volumeCount = volumeEnd.minus(volumeStart).dividedBy(volumeStep).floor().plus(1).toNumber();
    const roiCount = roiEndDec.minus(roiStartDec).dividedBy(roiStepDec).floor().plus(1).toNumber();
    const total = Math.max(1, volumeCount * roiCount);
    const reportEvery = Math.max(1, Math.floor(total / 50));
    let done = 0;
    console.log('%c  + start Simulation:', "color: green", performance.now());
    for (let volumePoints = volumeStart; volumePoints.lte(volumeEnd); volumePoints = volumePoints.plus(volumeStep)) {
        if (volumePoints.lte(0)) { continue; } // Volume 必须大于0
        for (let roiPoints = roiStartDec; roiPoints.lte(roiEndDec); roiPoints = roiPoints.plus(roiStepDec)) {
            if (roiPoints.lte(0)) { continue; } // ROI 必须大于0
            planParams.modelPlanParamsSale.payOrderQuantity = volumePoints;
            planParams.modelPlanParamsAdvertising.roi = roiPoints;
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