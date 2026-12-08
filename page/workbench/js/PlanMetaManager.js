/**
 * 方案管理器
 * 负责方案的增删改查和数据管理等功能
 */
import { Entity_PlanMeta } from '../../../domain/Entity_PlanMeta.js';
import { Entity_PlanParams } from '../../../domain/plan/Entity_PlanParams.js';
import { Repository_PlanMeta } from '../../../repository/Repository_PlanMeta.js';
import { Repository_PlanParams } from '../../../repository/Repository_PlanParams.js';
import { SimulationCore } from '../../../service/SimulationCore.js';
import { buildPlanSummary, normalizePlanSummary } from '../../../infrastructure/utils/PlanSummary.js';
// 格式化层唯一入口：toFixed / toLocaleString / 千分位只在 Format.js 里出现
import * as Format from '../../../infrastructure/utils/Format.js';

class PlanMetaManager {
	// 使用ES2025私有字段
	#Repository_PlanMeta;
	#Repository_PlanParams;
	#openEdityModalType = 'create';
	#elements = {};
	#modals = {};
	#workbenchData = {};
	#callbacks = {};
	#showToast = {};
	#allPlans = [];

	#updatePlanId = null;
	#removePlanId = null;
	#searchKeyword = '';
	#selectedPlanIds = new Set();
	#batchBarBound = false;
	#selectionMode = false;
	#minSummaryPlans = 2;
	#selectionKey = '';

	/**
	 * 构造函数
	 * @param {Object} options - 配置选项
	 * @param {Object} options.elements - DOM元素引用映射
	 * @param {Object} options.modals - 模态框实例映射
	 * @param {Object} options.callbacks - 回调函数映射
	 */
	constructor({ elements = {}, modals = {}, workbenchData = {}, callbacks = {}, showToast = {} }) {
		// 设置DOM元素引用
		this.#elements = elements;
		// 设置模态框实例
		this.#modals = modals;
		// 设置工作台数据
		this.#workbenchData = workbenchData;
		// 设置回调函数
		this.#callbacks = callbacks;
		// 设置toast函数
		this.#showToast = showToast;
		// 勾选方案（汇总报告用）：按数据空间隔离，可跨方案组
		this.#selectionKey = 'ecomplan:selection:' + (this.#workbenchData.currentWorkspace?.id || 'none');
		this.#loadPlanSelection();
		// 初始化数据仓库
		this.#Repository_PlanMeta = new Repository_PlanMeta(this.#workbenchData.currentWorkspace?.id);
		this.#Repository_PlanParams = new Repository_PlanParams(this.#workbenchData.currentWorkspace?.id);
	}

	/**
	 * 初始化方案管理器
	 */
	async initialize() {
		try {
			console.log('%c  plan init start', 'color: #00ff00', performance.now());
			// 初始化数据库
			await this.#Repository_PlanMeta.initDatabase();
			await this.#Repository_PlanParams.initDatabase();
			// 绑定批次栏（全选 / 查看汇总报告）
			this.#bindBatchBar();
			return true;
		} catch (error) {
			console.error('Failed to initialize plan manager:', error);
			this.#showToast.error('方案管理器初始化失败');
			return false;
		}
	}

	/**
	 * 加载指定方案组的所有方案
	 * 这个同时也算是入口，选择一个方案后
	 * 就会调用这个方法，来试图获取所有方案。
	 */
	async loadPlanMetasByGroup() {
		try {
			// 直接从PlanMetaRepository获取方案,毕竟，这个是打开方案详情时候触发的，而打开详情的时候，已经把相关是数据放到workbenchData了。
			const plans = await this.#Repository_PlanMeta.getPlanMetasByGroupId(this.#workbenchData.currentPlanGroup.id);
			if (this.#elements.planContent) {
				// 排序
				plans.sort((a, b) => new Date(b.updatedAt) - new Date(a.updatedAt));
				this.#allPlans = plans;
				// 渲染
				this.#filterAndRenderGroups();
				// 没有摘要的方案（老数据/刚复制）后台补算，不阻塞渲染
				this.#backfillSummaries(plans);
			}
			return plans;
		} catch (error) {
			console.error('Failed to load plans:', error);
			this.#showToast.error('加载方案失败');
			return [];
		}
	}

	// 为没有摘要的方案后台补算（老数据/刚复制），不阻塞界面
	#backfillSummaries(plans) {
		const pending = (plans || []).filter((plan) => !normalizePlanSummary(plan.summary));
		if (pending.length === 0) return;
		const core = new SimulationCore();
		pending.forEach(async (plan) => {
			try {
				const params = await this.#Repository_PlanParams.getPlanParamsById(plan.id);
				if (!params) return;
				const summary = buildPlanSummary(core.runSimulation(params));
				plan.summary = summary;
				await this.#Repository_PlanMeta.savePlanMeta(plan);
				this.#updateCardSummary(plan.id, summary);
			} catch (error) {
				console.warn("计算方案摘要失败", plan.name, error);
			}
		});
	}

	// 摘要算完后就地更新卡片数字
	#updateCardSummary(planId, summary) {
		const card = this.#elements.planContent?.querySelector(`.plan-item[data-plan-id="${planId}"]`);
		const normalized = normalizePlanSummary(summary);
		if (!card || !normalized) return;
		const profitEl = card.querySelector('.plan-card-profit');
		if (profitEl && normalized.profit !== null) {
			profitEl.textContent = this.#formatCompactMoney(normalized.profit);
			profitEl.classList.remove('is-empty');
			profitEl.classList.toggle('is-negative', normalized.profit < 0);
		}
		const rateEl = card.querySelector('.plan-card-profit-rate');
		if (rateEl) rateEl.textContent = normalized.profitRate === null ? '—' : this.#formatPercent(normalized.profitRate);
		const adEl = card.querySelector('.plan-card-ad-rate');
		if (adEl) adEl.textContent = normalized.adReturnRate === null ? '—' : this.#formatPercent(normalized.adReturnRate);
	}

	// 金额压缩：1 万～1 亿用「万」，1 亿以上用「亿」，尾数最多两位小数
	// 规则实现集中在 infrastructure/utils/Format.js（此处只决定 nil 文案）
	#formatCompactMoney(value) {
		return Format.fmtMoneyCompact(value, { trimZeros: true, nil: Format.PENDING });
	}
	#formatPercent(value) {
		return Format.fmtPercent(value, { digits: 2, nil: Format.EM_DASH });
	}

	#formatUpdatedAt(value) {
		const raw = String(value || '');
		const match = raw.match(/^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})/);
		if (match) return `${match[2]}-${match[3]} ${match[4]}:${match[5]}`;
		return raw;
	}
	#filterAndRenderGroups() {
		// 根据搜索关键词过滤
		let filteredPlanMeta = [...this.#allPlans];

		if (this.#searchKeyword) {
			const keyword = this.#searchKeyword.toLowerCase();
			filteredPlanMeta = filteredPlanMeta.filter(group =>
				group.name.toLowerCase().includes(keyword) ||
				(group.description && group.description.toLowerCase().includes(keyword))
			);
		}

		// 渲染列表
		this.#renderPlansList(filteredPlanMeta);
	}

	startSearch(key) {
		console.log('search keyword:', key);
		this.#searchKeyword = key;
		this.#filterAndRenderGroups();
	}

	/**
	 * 渲染方案列表
	 */
	#renderPlansList(filteredPlanMeta) {
		const { planContent } = this.#elements;
		if (!planContent) return;

		// 清空列表
		planContent.innerHTML = '';
		if (filteredPlanMeta.length === 0) {
			planContent.innerHTML = this.#searchKeyword
				? '<div class="plan-empty"><div class="plan-empty-title">没有找到匹配的方案</div><div class="plan-empty-desc">换个关键词试试，或清空搜索</div></div>'
				: '<div class="plan-empty"><div class="plan-empty-title">还没有方案</div><div class="plan-empty-desc">点右上角「新建方案」创建第一个推演方案</div></div>';
			return;
		}

		filteredPlanMeta.forEach(plan => {
			const summary = normalizePlanSummary(plan.summary);
			const summaryProfit = summary && summary.profit !== null ? summary.profit : null;
			const summaryProfitText = summaryProfit === null ? '待计算' : this.#formatCompactMoney(summaryProfit);
			const summaryProfitRate = summary && summary.profitRate !== null ? summary.profitRate : null;
			const summaryAdRate = summary && summary.adReturnRate !== null ? summary.adReturnRate : null;
			// 创建方案卡片元素
			const planItem = document.createElement('div');
			planItem.className = 'plan-item';
			planItem.dataset.planId = plan.id;
			planItem.innerHTML = `
			<div class="plan-item-header">
				<label class="plan-select-label" title="勾选后可查看汇总报告">
					<input type="checkbox" class="ui-checkbox plan-select-checkbox" data-plan-id="${plan.id}" ${this.#selectedPlanIds.has(plan.id) ? 'checked' : ''}>
				</label>
				<h3 class="plan-item-name">${plan.name}</h3>
			</div>
			<p class="plan-item-description">${plan.description}</p>
			<div class="plan-card-metrics">
				<div class="plan-card-metric">
					<span class="plan-card-metric-label">利润</span>
					<span class="plan-card-metric-value plan-card-profit ${summaryProfit === null ? 'is-empty' : ''} ${summaryProfit !== null && summaryProfit < 0 ? 'is-negative' : ''}">${summaryProfitText}</span>
				</div>
				<div class="plan-card-metric">
					<span class="plan-card-metric-label">利润率</span>
					<span class="plan-card-metric-value plan-card-profit-rate">${summaryProfitRate === null ? '—' : this.#formatPercent(summaryProfitRate)}</span>
				</div>
				<div class="plan-card-metric">
					<span class="plan-card-metric-label">推广回报率</span>
					<span class="plan-card-metric-value plan-card-ad-rate">${summaryAdRate === null ? '—' : this.#formatPercent(summaryAdRate)}</span>
				</div>
			</div>
			<div class="plan-item-foot">
				<span class="plan-item-updatedat">${this.#formatUpdatedAt(plan.updatedAt)} 更新</span>
				<div class="plan-item-actions">
					<button type="button" class="plan-action-text plan-view-btn">查看报告</button>
					<button type="button" class="plan-action-text plan-to-params-btn">调整方案</button>
					<span class="plan-action-sep"></span>
					<button type="button" class="plan-action-text plan-copy-btn">复制</button>
					<button type="button" class="plan-action-text plan-edit-btn">编辑</button>
					<button type="button" class="plan-action-text plan-delete-btn is-danger">删除</button>
				</div>
			</div>
			`;
			planContent.appendChild(planItem);

			// //绑定事件
			planItem.querySelector('.plan-edit-btn').addEventListener('click', () => this.#openEditPlanModal_Modify(plan.id));
			planItem.querySelector('.plan-delete-btn').addEventListener('click', () => this.#openRemovePlanModal(plan.id, plan.name));

			planItem.querySelector('.plan-to-params-btn').addEventListener('click', () => this.#callbacks.toParams(plan));
			planItem.querySelector('.plan-view-btn').addEventListener('click', () => this.#callbacks.toReport(plan));

			planItem.querySelector('.plan-copy-btn').addEventListener('click', () => this.#copyPlan(plan));
			planItem.querySelector('.plan-select-checkbox')?.addEventListener('change', (event) => {
				this.#onPlanSelected(plan.id, event.target.checked);
			});
		});

		this.#updateBatchBar();
	}

	/**
	 * 勾选方案（汇总报告用）：按数据空间隔离，可跨方案组
	 */
	#loadPlanSelection() {
		try {
			const raw = localStorage.getItem(this.#selectionKey);
			this.#selectedPlanIds = new Set(raw ? JSON.parse(raw) : []);
		} catch (error) {
			this.#selectedPlanIds = new Set();
		}
	}

	#savePlanSelection() {
		try {
			localStorage.setItem(this.#selectionKey, JSON.stringify([...this.#selectedPlanIds]));
		} catch (error) { /* 忽略存储失败 */ }
	}

	#bindBatchBar() {
		if (this.#batchBarBound) return;
		this.#batchBarBound = true;

		// 全选（文档级委托，列表重渲染不丢）
		document.addEventListener('change', (event) => {
			const target = event.target;
			if (!target || target.id !== 'plan-select-all') return;
			const checked = target.checked;
			document.querySelectorAll('.plan-select-checkbox').forEach((checkbox) => {
				checkbox.checked = checked;
				this.#onPlanSelected(checkbox.dataset.planId, checked);
			});
		});

		// 进入/退出选择模式、查看汇总
		document.addEventListener('click', (event) => {
			const action = event.target && event.target.closest
				? event.target.closest('#plan-select-mode-btn, #plan-exit-selection-btn, #plan-summary-btn, #plan-compare-btn')
				: null;
			if (!action) return;
			if (action.id === 'plan-select-mode-btn') this.#enterSelectionMode();
			else if (action.id === 'plan-exit-selection-btn') this.#exitSelectionMode();
			else if (action.id === 'plan-summary-btn') this.#openPlanSummary();
			else if (action.id === 'plan-compare-btn') this.#openPlanCompare();
		});

		// Esc 退出选择模式
		document.addEventListener('keydown', (event) => {
			if (event.key === 'Escape' && this.#selectionMode) {
				event.preventDefault();
				this.#exitSelectionMode();
			}
		});

		this.#updateBatchBar();
	}

	#enterSelectionMode() {
		this.#selectionMode = true;
		document.body.classList.add('is-selection-mode');
		document.querySelector('.plan-toolbar-normal')?.setAttribute('hidden', '');
		document.querySelector('.plan-toolbar-selection')?.removeAttribute('hidden');
		this.#selectedPlanIds.clear();
		this.#savePlanSelection();
		document.querySelectorAll('.plan-select-checkbox').forEach((checkbox) => { checkbox.checked = false; });
		this.#updateBatchBar();
	}

	#exitSelectionMode() {
		this.#selectionMode = false;
		document.body.classList.remove('is-selection-mode');
		document.querySelector('.plan-toolbar-normal')?.removeAttribute('hidden');
		document.querySelector('.plan-toolbar-selection')?.setAttribute('hidden', '');
		this.#selectedPlanIds.clear();
		this.#savePlanSelection();
		document.querySelectorAll('.plan-select-checkbox').forEach((checkbox) => { checkbox.checked = false; });
		this.#updateBatchBar();
	}
	#onPlanSelected(planId, checked) {
		if (!planId) return;
		if (checked) this.#selectedPlanIds.add(planId);
		else this.#selectedPlanIds.delete(planId);
		this.#savePlanSelection();
		this.#updateBatchBar();
	}

	#updateBatchBar() {
		const hint = document.getElementById('plan-selected-hint');
		const summaryBtn = document.getElementById('plan-summary-btn');
		const selectAll = document.getElementById('plan-select-all');
		const count = this.#selectedPlanIds.size;
		const canSummary = count >= this.#minSummaryPlans;
		if (hint) hint.textContent = canSummary
			? `已选 ${count} 个方案`
			: `已选 ${count} 个方案 · 至少选 ${this.#minSummaryPlans} 个可汇总`;
		if (summaryBtn) {
			summaryBtn.disabled = !canSummary;
			summaryBtn.title = canSummary ? '' : `至少选择 ${this.#minSummaryPlans} 个方案才能查看汇总报告`;
		}
		const compareBtn = document.getElementById('plan-compare-btn');
		if (compareBtn) {
			compareBtn.disabled = !canSummary;
			compareBtn.title = canSummary ? '' : `至少选择 ${this.#minSummaryPlans} 个方案才能对比`;
		}
		if (selectAll) {
			const boxes = [...document.querySelectorAll('.plan-select-checkbox')];
			const checkedCount = boxes.filter((box) => box.checked).length;
			selectAll.checked = boxes.length > 0 && checkedCount === boxes.length;
			selectAll.indeterminate = checkedCount > 0 && checkedCount < boxes.length;
		}
	}
	#openPlanSummary() {
		const workspaceId = this.#workbenchData.currentWorkspace?.id;
		if (!workspaceId) { this.#showToast.error('未找到当前数据空间'); return; }
		if (this.#selectedPlanIds.size < this.#minSummaryPlans) { this.#showToast.info(`至少选择 ${this.#minSummaryPlans} 个方案才能汇总`); return; }
		const planIds = [...this.#selectedPlanIds].join(',');
		window.open(`/page/planReport/planReportSummary.html?workspaceId=${encodeURIComponent(workspaceId)}&planIds=${encodeURIComponent(planIds)}`, '_blank');
	}

	#openPlanCompare() {
		const workspaceId = this.#workbenchData.currentWorkspace?.id;
		if (!workspaceId) { this.#showToast.error('未找到当前数据空间'); return; }
		if (this.#selectedPlanIds.size < this.#minSummaryPlans) { this.#showToast.info(`至少选择 ${this.#minSummaryPlans} 个方案才能对比`); return; }
		const planIds = [...this.#selectedPlanIds].join(',');
		window.open(`/page/planReport/planReportCompare.html?workspaceId=${encodeURIComponent(workspaceId)}&planIds=${encodeURIComponent(planIds)}`, '_blank');
	}

	/**
	 * 删除方案时同步移出勾选（由删除流程调用）
	 */
	removePlanSelection(planId) {
		if (this.#selectedPlanIds.delete(planId)) {
			this.#savePlanSelection();
			this.#updateBatchBar();
		}
	}

	/**
	 * 选择方案,ID是通过事件传递过来的。可以查看点击事件绑定的位置。（就在这个文档里边。在一个渲染的方法里。）
	 */
	async activePlan(planId) {
		try {
			// 直接从PlanMetaRepository获取方案详情
			this.#workbenchData.currentPlan = await this.#Repository_PlanMeta.getPlanById(planId);

			if (plan) {
				// 触发选择回调
				this.#callbacks.onPlanActived?.();
			}
			return plan;
		} catch (error) {
			console.error('Failed to select plan:', error);
			this.#showToast.error('选择方案失败');
			return null;
		}
	}

	/**
	 * 打开新建方案模态框
	 */
	openEditPlanModal_Create() {
		if (!this.#workbenchData.currentPlanGroup) {
			this.#showToast.error('请先选择一个方案组');
			return;
		}

		this.#openEdityModalType = 'create';
		this.#elements.planNameInput.value = '';
		this.#elements.planNameInput.focus();
		this.#elements.planDescriptionInput.value = '';
		this.#elements.planEditModalTitle.textContent = '新建方案';
		this.#modals['plan-edit-modal'].show();
	}

	/**
	 * 打开编辑方案模态框
	 * 这个还没到呢。这个。。是不是修改当前 很难搞啊。不一定是修改当前 再说，现在还没到修改这一步呢
	 * 新建 筛选 查询后的渲染  还没完事呢
	 * 对了 修改的按钮多了去了，可不是只有一个，所以，，这个修改是内部渲染时候创建的事件。
	 * 包括 删除等都内部渲染时候绑定是事件，所以，一定需要id。如果是这样的话。。保存。。保存
	 * 如果是编辑（修改），那么保存就需要提供修改的那个方案。
	 * 如果是新建。那么等于传递的参数是null
	 */
	async #openEditPlanModal_Modify(planId) {
		try {
			this.#updatePlanId = planId;
			console.log("%c 打开编辑方案模态框", "color: #007bff; font-size: 16px; font-weight: bold;");
			// 直接从PlanMetaRepository获取方案
			const plan = await this.#Repository_PlanMeta.getPlanMetaById(planId);
			if (plan) {
				this.#openEdityModalType = 'modify';
				this.#elements.planNameInput.value = plan.name;
				this.#elements.planDescriptionInput.value = plan.description || '';
				this.#elements.planEditModalTitle.textContent = '编辑方案';
				// 显示模态框
				this.#modals['plan-edit-modal'].show();
			}
		} catch (error) {
			console.error('Failed to load plan for editing:', error);
			this.#showToast.error('加载方案信息失败');
		}
	}

	/**
	 * 保存方案
	 */
	async savePlanMeta() {
		try {
			let plan = null;
			console.log("%c 保存方案", "color: #007bff; font-size: 16px; font-weight: bold;");
			if (this.#openEdityModalType === 'create') {
				plan = new Entity_PlanMeta({
					id: crypto.randomUUID(),
					groupId: this.#workbenchData.currentPlanGroup.id,
					name: this.#elements.planNameInput.value,
					description: this.#elements.planDescriptionInput.value || '',
					enabled: false
				})
				await this.#Repository_PlanMeta.savePlanMeta(plan);
			} else if (this.#openEdityModalType === 'modify') {
				// 先查，然后改，然后保存，用EF core 的那种方式。
				// 得考虑考虑，修改未必是当前激活的方案。除非能确定激活相关的环节。
				const existingPlan = await this.#Repository_PlanMeta.getPlanMetaById(this.#updatePlanId);
				if (existingPlan) {
					// 更新方案属性
					existingPlan.name = this.#elements.planNameInput.value;
					existingPlan.description = this.#elements.planDescriptionInput.value || '';
					await this.#Repository_PlanMeta.savePlanMeta(existingPlan);
					this.#workbenchData.currentPlan = existingPlan;
					plan = existingPlan;
				}
			}

			// 关闭模态框
			this.#modals['plan-edit-modal'].hide();
			// 刷新方案列表
			await this.loadPlanMetasByGroup();
			// 显示成功消息
			this.#showToast.success(plan.name ? '方案更新成功' : '方案创建成功');

			// 触发保存回调
			this.#callbacks.onPlanSaved?.(this.#openEdityModalType, plan);

			return plan;
		} catch (error) {
			console.error('Failed to save plan:', error);
			this.#showToast.error('保存方案失败');
			return false;
		}
	}

	/**
	 * 准备删除
	 */
	#openRemovePlanModal(id, name) {
		// 存储要删除的方案ID
		this.#removePlanId = id;

		// 更新删除确认文本
		if (this.#elements.removePlanConfirmText) {
			this.#elements.removePlanConfirmText.textContent =
				`确定要删除方案"${name}"吗？此操作不可撤销。`
		}

		// 显示删除确认模态框
		this.#modals['remove-plan-confirm-modal'].show();
	}

	/**
	 * 确认删除
	 */
	async confirmDelete() {
		try {
			const targetPlanId = this.#removePlanId;
			// 直接从PlanMetaRepository删除方案
			const deleted = await this.#Repository_PlanMeta.deletePlanMeta(this.#removePlanId);
			this.#removePlanId = null;
			if (deleted) {
				// 勾选列表里同步移除
				this.removePlanSelection(targetPlanId);
				// 触发清空选中回调
				this.#callbacks.onActivedCleared?.();
			}

			// 关闭删除模态框
			this.#modals['remove-plan-confirm-modal'].hide();
			// 刷新方案列表
			await this.loadPlanMetasByGroup();
			// 显示成功消息
			this.#showToast.success('删除成功');

			// 触发删除回调
			this.#callbacks.onPlanRemoved?.(deleted);



			return true;
		} catch (error) {
			console.error('Failed to delete:', error);
			this.#showToast.error('删除失败');
			return false;
		}
	}

	async removeAll(groupId) {
		try {
			// 直接从PlanMetaRepository删除方案
			const deleted = await this.#Repository_PlanMeta.deletePlanMetasByGroupId(groupId);
			if (deleted) {
				// 触发清空选中回调
				this.#callbacks.onActivedCleared?.();
			}
		} catch (error) {
			console.error('Failed to delete:', error);
			this.#showToast.error('删除失败');
			return false;
		}
	}

	async #copyPlan(plan) {
		// 方案的复制有两部分组成
		// 1. 复制方案元数据
		// 2. 复制方案数据

		// 读取现有方案元数据
		const existingPlanMeta = await this.#Repository_PlanMeta.getPlanMetaById(plan.id);
		// 生成不重复的副本名称：原名 - 副本 / 原名 - 副本 2 ...
		const baseName = existingPlanMeta.name.replace(/ - 副本( \d+)?$/, '');
		const siblings = await this.#Repository_PlanMeta.getPlanMetasByGroupId(existingPlanMeta.groupId);
		const usedNames = new Set(siblings.map((item) => item.name));
		let copyName = baseName + ' - 副本';
		let copyIndex = 2;
		while (usedNames.has(copyName)) {
			copyName = baseName + ' - 副本 ' + copyIndex;
			copyIndex += 1;
		}
		// 创建一个新的方案元数据对象（摘要一并复制，保证卡片立即有数字）
		const newPlanMeta = new Entity_PlanMeta({
			id: crypto.randomUUID(),
			groupId: existingPlanMeta.groupId,
			name: copyName,
			description: existingPlanMeta.description,
			enabled: existingPlanMeta.enabled,
			summary: existingPlanMeta.summary ?? null
		});
		// 保存新的方案元数据
		await this.#Repository_PlanMeta.savePlanMeta(newPlanMeta);
		// 读取现有方案数据（没有参数时只复制元数据）
		const existingPlanParam = await this.#Repository_PlanParams.getPlanParamsById(plan.id);
		if (!existingPlanParam) {
			await this.loadPlanMetasByGroup();
			this.#showToast.success('方案复制成功（原方案还没有参数）');
			return;
		}
		// 创建一个新的方案数据对象
		const newPlanParam = new Entity_PlanParams({
			id: newPlanMeta.id, // 使用新的方案元数据ID
		});
		newPlanParam.modelPlanParamsSale = existingPlanParam.modelPlanParamsSale;
		newPlanParam.modelPlanParamsRefund = existingPlanParam.modelPlanParamsRefund;
		newPlanParam.modelPlanParamsGoods = existingPlanParam.modelPlanParamsGoods;
		newPlanParam.modelPlanParamsGift = existingPlanParam.modelPlanParamsGift;
		newPlanParam.modelPlanParamsExpensePerOrder = existingPlanParam.modelPlanParamsExpensePerOrder;
		newPlanParam.modelPlanParamsExpenseMNPerOrder = existingPlanParam.modelPlanParamsExpenseMNPerOrder;
		newPlanParam.modelPlanParamsExpenseFixed = existingPlanParam.modelPlanParamsExpenseFixed;
		newPlanParam.modelPlanParamsAdvertising = existingPlanParam.modelPlanParamsAdvertising;
		// 保存新的方案数据
		await this.#Repository_PlanParams.savePlanParams(newPlanParam);

		// 刷新方案列表
		await this.loadPlanMetasByGroup();
		// 显示成功消息
		this.#showToast.success(plan.name ? '方案复制成功' : '方案复制成功');

		// 触发保存回调
		this.#callbacks.onPlanSaved?.(this.#openEdityModalType, plan);
	}
}

export default PlanMetaManager;