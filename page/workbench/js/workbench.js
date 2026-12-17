/**
 * 工作台页面的主类
 * 负责整合数据管理和视图控制
 */
import PlanGroupManager from './PlanGroupManager.js';
import { planWindowName } from '../../shared/window-name.js';
import PlanMetaManager from './PlanMetaManager.js';
import WorkspaceManager from './WorkspaceManager.js';
import { addSampleData } from './sampleData.js';

class Workbench {
	// 空间管理
	#WorkspaceManager
	// 方案组管理
	#PlanGroupManager;
	// 方案管理
	#PlanMetaManager;
	#elements = {};
	#modals = {};
	#workbenchData = {
		currentWorkspace: null,
		currentPlanGroup: null,
		currentPlan: null,
	}
	#showToast = {};

	/**
	 * 构造函数
	 */
	constructor() {
		this.#setHeaderHeight()
	}

	/**
   * 初始化工作台
   */
	async initialize() {

		try {
			console.log('%c+ workbench init start', 'color: green;font-weight: bold;', performance.now(),);
			// 初始化提示信息函数
			this.#initializeShowToast();
			// 初始化DOM元素引用
			this.#initializeElements();
			// t74：参数页/报告页的「帮助」跳到工作台 ?help=1，这里自动打开使用说明
			try {
				if (new URLSearchParams(window.location.search).get('help') === '1') {
					setTimeout(() => this.#modals['help-modal']?.show(), 300);
				}
			} catch (e) { }
			// 初始化模态框
			this.#initializeModals();
			// 初始化工作区管理器
			this.#initializeWorkspaceManager();
			// 初始化工作区管理器
			await this.#WorkspaceManager.initialize();
			// 初始化方案组管理器
			this.#initializePlanGroupManager();
			// 初始化方案管理器
			this.#initializePlanMetaManager();
			// 初始化方案组管理器
			await this.#PlanGroupManager.initialize();
			// 初始化方案管理器
			await this.#PlanMetaManager.initialize();
			// 设置事件监听
			this.#initializeEventListeners();
			// HIG：搜索清除、Esc 清空、Ctrl/Cmd+F 聚焦
			this.#initializeSearchEnhancements();
			this.#initializeStickyGroupHeader();
			console.log('%c+ workbench init success', 'color: green;font-weight: bold;', performance.now(),);

			const navigationEntry = performance.getEntriesByType('navigation')[0];
			console.log('导航开始时间:', navigationEntry.startTime);
			console.log('DOMContentLoaded 事件触发时间:', navigationEntry.domContentLoadedEventStart);
			console.log('页面加载完成时间:', navigationEntry.loadEventStart);
		}
		catch (error) {
			console.error('Failed to initialize workbench:', error);
			alert('工作台初始化失败，请刷新页面重试-1');
		}
	}

	/**
	 * 将DOM元素转为DOM对象
	 */
	#initializeElements() {
		const elements_id = {
			createGroupBtn: 'create-group-btn',
			emptyCreateGroupBtn: 'empty-create-group',
			modifyGroupBtn: 'modify-group-btn',
			removeGroupBtn: 'remove-group-btn',
			saveGroupBtn: 'save-group-btn',
			removeGroupConfirmBtn: 'remove-group-confirm-btn',

			createPlanBtn: 'create-plan-btn',
			savePlanBtn: 'save-plan-btn',
			removePlanConfirmBtn: 'remove-plan-confirm-btn',



			//放方案组item的地方
			groupContent: 'group-content',
			// 搜索框
			groupSearchInput: 'group-search',
			planSearchInput: 'plan-search',
			workspaceSearchInput: 'workspace-search',
			// 分页控件
			groupPagination: 'group-pagination',
			// 页码信息
			groupPageInfo: 'group-page-info',
			groupStartItem: 'group-start-item',
			groupEndItem: 'group-end-item',
			groupTotalItems: 'group-total-items',
			groupPrevPageBtn: 'group-prev-page',
			groupNextPageBtn: 'group-next-page',

			// 右侧方案组详情
			groupDetail: 'group-detail',
			activeGroupName: 'active-group-name',
			activeGroupUpdatedAt: 'active-group-updated-at',
			activeGroupPlanCount: 'active-group-plan-count',
			activeGroupDescription: 'active-group-description',
			// 放方案的容器
			planContent: 'plan-content',

			// 方案组编辑模态框元素
			groupEditModalTitle: 'group-edit-modal-title',
			groupNameInput: 'group-name-input',
			groupDescriptionInput: 'group-description-input',
			// 方案编辑模态框元素
			planEditModalTitle: 'plan-edit-modal-title',
			planNameInput: 'plan-name-input',
			planDescriptionInput: 'plan-description-input',

			// 删除确认文本
			helpBtn: 'help-btn',
			sampleDataBtn: 'sample-data-btn',
			removeGroupConfirmText: 'remove-group-confirm-text',
			removePlanConfirmText: 'remove-plan-confirm-text',
			removeWorkspaceConfirmText: 'remove-workspace-confirm-text',
			removeWorkspaceConfirmTextAgin: 'remove-workspace-confirm-text-agin',

			//空间管理
			workspaceShowBtn: 'workspace-show-btn',
			workspaceCloseBtn: 'workspace-close-btn',
			workbenchContainer: 'workbench-container',
			workspaceContainer: 'workspace-container',
			workspaceBackdrop: 'workspace-backdrop',

			createSpaceBtn: 'create-space-btn',
			workspaceTable: 'workspace-table',
			workspaceTableBody: 'workspace-table-body',

			// 空间编辑模态框元素
			workspaceEditModalTitle: 'workspace-edit-modal-title',
			workspaceNameInput: 'workspace-name-input',
			workspaceDescriptionInput: 'workspace-description-input',
			saveWorkspaceBtn: 'save-workspace-btn',

			removeWorkspaceConfirmBtn: 'remove-workspace-confirm-btn',
			removeWorkspaceConfirmBtnAgin: 'remove-workspace-confirm-btn-agin',

			currentWorkspaceName: 'current-workspace-name',

			// 空间管理
			storageQuota: 'storage-quota',
			storageUsed: 'storage-used',
			persistence: 'persistence',

		};
		const element_class = {

		};
		// 使用Object.entries和解构赋值
		for (const [key, id] of Object.entries(elements_id)) {
			this.#elements[key] = document.getElementById(id);
		}
		for (const [key, class_name] of Object.entries(element_class)) {
			this.#elements[key] = document.querySelectorAll(class_name);
		}
	}

	/**
	 * 初始化模态框
	 */
	#initializeModals() {
		// 初始化所有模态框（原生实现）
		const modalIds = ['group-edit-modal', 'remove-group-confirm-modal', 'plan-edit-modal', 'remove-plan-confirm-modal',
			'workspace-edit-modal', 'remove-workspace-confirm-modal', 'remove-workspace-confirm-modal-agin', 'help-modal'];



		for (const id of modalIds) {
			const element = document.getElementById(id);
			if (element) {
				this.#modals[id] = ui.modal(element);

				element.addEventListener('hide.ui.modal', () => {
					//清理焦点
					document.activeElement.blur();
				});
			}
		}
	}

	/**
	 * 初始化提示信息函数
	 */
	#initializeShowToast() {
		this.#showToast = {
			success: (message) => window.ui.toast(message, 'success', 2000),
			warning: (message) => window.ui.toast(message, 'warning', 2000),
			error: (message) => window.ui.toast(message, 'danger', 2000),
			info: (message) => window.ui.toast(message, 'info', 2000),
		};
	}

	#initializeWorkspaceManager() {
		// 配置回调函数
		const callbacks = {
			onActived: (workspace) => {
				console.log('Workspace actived:', workspace);
			},
			onSaved: (workspace) => {
				console.log('Workspace saved:', workspace);
			},
			onRemoved: (workspace) => {
				console.log('Workspace removed:', workspace);
			},
			onWorkspaceEnabled: (workspace) => {
				// this.#hideGroupDetail();
				// this.#workbenchData.currentPlanGroup = null;
				// this.#workbenchData.currentPlan = null;
				// this.#closeWorkspace();
				// this.initialize();

				// 直接刷新页面，这样就不用手动GC，写什么destroy()之类的东西了。
				// destroy()太专业了，太复杂了，太容易漏掉了。
				location.reload();
			}
		};

		// 创建工作区管理器实例
		this.#WorkspaceManager = new WorkspaceManager({
			elements: this.#elements,
			modals: this.#modals,
			workbenchData: this.#workbenchData,
			callbacks: callbacks,
			showToast: this.#showToast,
		});
	}

	/**
	 * 初始化方案组管理器
	 */
	#initializePlanGroupManager() {
		// 配置回调函数
		const callbacks = {
			onActived: () => {
				// 其内部已经更新了workbenchData.currentPlanGroup
				// 由于切换了方案组，所以需要清除当前方案
				this.#workbenchData.currentPlan = null;
				if (this.#PlanMetaManager) {
					this.#PlanMetaManager.loadPlanMetasByGroup();
					this.#showGroupDetail();
				}
			},
			onSaved: (group) => {
			},
			onRemoved: (oldGroup) => {
				this.#PlanMetaManager.removeAll(oldGroup.id);
				this.#hideGroupDetail();
				this.#workbenchData.currentPlanGroup = null;
				this.#workbenchData.currentPlan = null;
			},
			onActiveCleared: (oldGroup) => {

			}
		};

		// 创建方案组管理器实例
		this.#PlanGroupManager = new PlanGroupManager({
			elements: this.#elements,
			modals: this.#modals,
			workbenchData: this.#workbenchData,
			callbacks: callbacks,
			showToast: this.#showToast,
		});
	}

	/**
	 * 初始化方案管理器
	 */
	#initializePlanMetaManager() {
		// 配置回调函数
		const callbacks = {
			onPlanActived: (plan) => {
			},
			onPlanSaved: (openEdityModalType, plan) => {
				if (openEdityModalType === 'create') {
					// GroupMeta.count++
					this.#PlanGroupManager.updatePlanCount(1);
				}
			},
			onPlanRemoved: (planId) => {
				console.log('Plan removed:', planId);
				this.#PlanGroupManager.updatePlanCount(-1);
			},
			onActivedCleared: () => {
			},
			toParams: (plan) => {
				// 打开参数编辑页面（同方案的参数页已开着时，切到那个标签）
				const win = window.open(`/page/planParams/planParams.html?workspaceId=${this.#workbenchData.currentWorkspace.id}&groupId=${this.#workbenchData.currentPlanGroup.id}&planId=${plan.id}`, planWindowName('params', plan.id));
				win?.focus?.();
			},
			toReport: (plan) => {
				// 打开报告页面（同方案的报告页已开着时，切到那个标签）
				const win = window.open(`/page/planReport/planReport.html?workspaceId=${this.#workbenchData.currentWorkspace.id}&groupId=${this.#workbenchData.currentPlanGroup.id}&planId=${plan.id}`, planWindowName('report', plan.id));
				win?.focus?.();
			},
		};

		// 创建方案管理器实例
		this.#PlanMetaManager = new PlanMetaManager({
			elements: this.#elements,
			modals: this.#modals,
			workbenchData: this.#workbenchData,
			callbacks: callbacks,
			showToast: this.#showToast,
		});
	}

	/**
	 * 设置事件监听
	 */
	#initializeEventListeners() {
		// 使用Map和forEach优化事件监听设置
		const clickListeners = new Map([
			['createGroupBtn', () => this.#PlanGroupManager.openEditGroupModal_Create()],
			// A3.1：空态按钮走与顶部「新建」完全相同的处理器
			['emptyCreateGroupBtn', () => this.#PlanGroupManager.openEditGroupModal_Create()],
			['modifyGroupBtn', () => this.#PlanGroupManager.openEditGroupModal_Modify()],
			['removeGroupBtn', () => this.#PlanGroupManager.openRemoveGroupModal()],
			['saveGroupBtn', () => this.#PlanGroupManager.saveGroup()],
			['removeGroupConfirmBtn', () => this.#PlanGroupManager.confirmDelete()],

			['createPlanBtn', () => this.#PlanMetaManager.openEditPlanModal_Create()],
			['removePlanBtn', () => this.#PlanMetaManager.openRemovePlanModal()],
			['savePlanBtn', () => this.#PlanMetaManager.savePlanMeta()],
			['removePlanConfirmBtn', () => this.#PlanMetaManager.confirmDelete()],

			// 空间管理
			['workspaceShowBtn', () => this.#showWorkspace()],
			['helpBtn', () => this.#modals['help-modal']?.show()],
			['sampleDataBtn', () => this.#addSampleData()],
			['workspaceCloseBtn', () => this.#closeWorkspace()],
			['workspaceBackdrop', () => this.#closeWorkspace()],
			['createSpaceBtn', () => this.#WorkspaceManager.openEditWorkspaceModal_Create()],
			['removeSpaceBtn', () => this.#WorkspaceManager.openRemoveWorkspaceModal()],
			['saveWorkspaceBtn', () => this.#WorkspaceManager.saveWorkspace()],
			['removeWorkspaceConfirmBtn', () => this.#WorkspaceManager.openRemoveWorkspaceModalAgin()],
			['removeWorkspaceConfirmBtnAgin', () => this.#WorkspaceManager.confirmDelete()],

		]);

		for (const [elementKey, handler] of clickListeners) {
			this.#elements[elementKey]?.addEventListener('click', handler);
		}

		// Esc 关闭数据空间面板（有弹窗时不抢 Esc）
		document.addEventListener('keydown', (e) => {
			if (e.key !== 'Escape') return;
			if (this.#elements.workspaceContainer?.classList.contains('u-hidden')) return;
			if (document.querySelector('.ui-dialog.show')) return;
			this.#closeWorkspace();
		});

		// 监听搜索框输入事件
		this.#elements.groupSearchInput?.addEventListener('input', (e) => {
			this.#PlanGroupManager.startSearch(e.target.value.trim());
		});
		// 监听搜索框输入事件
		this.#elements.planSearchInput?.addEventListener('input', (e) => {
			this.#PlanMetaManager.startSearch(e.target.value.trim());
		});
		// 监听搜索框输入事件
		this.#elements.workspaceSearchInput?.addEventListener('input', (e) => {
			this.#WorkspaceManager.startSearch(e.target.value.trim());
		});



		// 监听窗口大小变化，动态调整内容区域高度
		window.addEventListener('resize', () => {
			this.#setHeaderHeight();
		});
	}

	// 其实不是设置header标签的高度，而是设置--header-height变量的值
	#setHeaderHeight() {
		//计算header标签的高度
		const headerHeight = document.querySelector('header').offsetHeight;
		document.documentElement.style.setProperty('--header-height', `${headerHeight}px`);
	}
	// 方案组标题合并吸顶：滚动后出现一条 58px 的组名 + 方案操作条
	#initializeStickyGroupHeader() {
		const bar = document.getElementById("group-compact-bar");
		const main = document.querySelector(".wb-main");
		const detail = document.getElementById("group-detail");
		if (!bar || !main || !detail) return;
		const nameEl = document.getElementById("gcb-name");
		const metaEl = document.getElementById("gcb-meta");
		const sourceName = document.getElementById("active-group-name");
		const sourceCount = document.getElementById("active-group-plan-count");
		const compactSearch = document.getElementById("gcb-search");
		const planSearch = document.getElementById("plan-search");
		let compact = false;
		let planComposing = false;
		let compactComposing = false;
		let pendingCompactFocus = false;
		const focusCompactSearch = () => {
			if (!compactSearch) return;
			compactSearch.focus();
			const end = compactSearch.value.length;
			try { compactSearch.setSelectionRange(end, end); } catch (e) { }
		};

		const sync = () => {
			if (nameEl) nameEl.textContent = sourceName?.textContent.trim() || "方案组";
			if (metaEl) metaEl.textContent = `${sourceCount?.textContent.trim() || "0"} 个方案`;
		};

		const setCompact = (next) => {
			if (next === compact) return;
			compact = next;
			bar.hidden = !next;
			document.body.classList.toggle("wb-head-compact", next);
			if (next) {
				sync();
				// 用户在原来的搜索框里搜索时，把焦点安全交给吸顶搜索框
				if (planSearch && document.activeElement === planSearch) {
					compactSearch.value = planSearch.value;
					if (planComposing) pendingCompactFocus = true;
					else focusCompactSearch();
				}
			}
		};

		const update = () => {
			// 每次评估都同步“搜索中”状态，保证吸顶出现时原头部一定被隐藏
			syncSearching();
			// 中文输入法组合过程中不要切换吸顶，避免打断拼音组合
			if (planSearch && document.activeElement === planSearch && planComposing) return;
			const detailVisible = detail && getComputedStyle(detail).display !== "none";
			if (!detailVisible || document.body.classList.contains("is-selection-mode")) { setCompact(false); return; }
			// 在吸顶条里搜索时，过滤后内容变短会让 scrollTop 回落，必须保持吸顶条可见
			const searching = compactSearch && compactSearch.value.trim() !== "";
			if (searching) { if (!compact) setCompact(true); return; }
			const y = main.scrollTop;
			// 原组标题完全滚出视口后才出现吸顶条；向上滚到标题即将出现前就收起
			if (!compact && y > 260) setCompact(true);
			else if (compact && y < 180) setCompact(false);
		};

		main.addEventListener("scroll", update, { passive: true });
		new MutationObserver(update).observe(document.body, { attributes: true, attributeFilter: ["class"] });
		new MutationObserver(() => { if (compact) sync(); }).observe(sourceName || detail, { childList: true, subtree: true, characterData: true });

		// 搜索同步：两边任一输入都写回主搜索框
		const syncSearching = () => {
			document.body.classList.toggle("wb-searching", !!(compactSearch && compactSearch.value.trim()));
		};
		const focusPlanList = () => {
			const planContent = document.getElementById("plan-content");
			if (!planContent) return;
			const mainRect = main.getBoundingClientRect();
			const contentTop = planContent.getBoundingClientRect().top;
			main.scrollTop += contentTop - (mainRect.top + 58);
		};
		const handleCompactSearch = () => {
			syncSearching();
			if (!planSearch) return;
			planSearch.value = compactSearch.value;
			planSearch.dispatchEvent(new Event("input", { bubbles: true }));
			if (!compactSearch.value.trim()) {
				// 清空搜索：回到顶部并收起吸顶条，恢复原标题与焦点
				main.scrollTop = 0;
				setCompact(false);
				requestAnimationFrame(() => {
					planSearch.focus();
					const end = planSearch.value.length;
					try { planSearch.setSelectionRange(end, end); } catch (e) { }
				});
				return;
			}
			requestAnimationFrame(focusPlanList);
		};
		compactSearch?.addEventListener("compositionstart", () => { compactComposing = true; });
		compactSearch?.addEventListener("compositionend", () => {
			compactComposing = false;
			handleCompactSearch();
		});
		compactSearch?.addEventListener("input", () => {
			if (compactComposing) return;
			handleCompactSearch();
		});
		planSearch?.addEventListener("compositionstart", () => { planComposing = true; });
		planSearch?.addEventListener("compositionend", () => {
			planComposing = false;
			if (compactSearch) compactSearch.value = planSearch.value;
			if (pendingCompactFocus && compact) {
				pendingCompactFocus = false;
				focusCompactSearch();
			}
			// 组合结束再次评估是否该进入吸顶，并交接焦点
			update();
		});
		planSearch?.addEventListener("input", () => {
			if (planComposing) return;
			if (compactSearch && compactSearch.value !== planSearch.value) compactSearch.value = planSearch.value;
			syncSearching();
		});
		const forward = (id, targetId) => {
			document.getElementById(id)?.addEventListener("click", () => document.getElementById(targetId)?.click());
		};
		forward("gcb-select", "plan-select-mode-btn");
		forward("gcb-create", "create-plan-btn");
		forward("gcb-modify", "modify-group-btn");
		forward("gcb-remove", "remove-group-btn");

		update();
	}
	#initializeSearchEnhancements() {
		const inputs = [this.#elements.groupSearchInput, this.#elements.planSearchInput].filter(Boolean);
		inputs.forEach((input) => {
			const box = input.closest('.search-container') || input.parentElement;
			if (!box || box.querySelector('.search-clear')) return;
			const clear = document.createElement('button');
			clear.type = 'button';
			clear.className = 'search-clear';
			clear.setAttribute('aria-label', '清空搜索');
			clear.textContent = '×';
			box.appendChild(clear);

			const sync = () => clear.classList.toggle('is-visible', input.value.trim().length > 0);
			const reset = () => {
				input.value = '';
				input.dispatchEvent(new Event('input', { bubbles: true }));
				clear.classList.remove('is-visible');
				input.focus();
			};

			input.addEventListener('input', sync);
			input.addEventListener('keydown', (event) => {
				if (event.key === 'Escape' && input.value) {
					event.preventDefault();
					reset();
				}
			});
			clear.addEventListener('click', reset);
			sync();
		});

		document.addEventListener('keydown', (event) => {
			const key = (event.key || '').toLowerCase();
			if (!(event.ctrlKey || event.metaKey) || key !== 'f') return;
			const detail = document.getElementById('group-detail');
			const detailShown = detail && getComputedStyle(detail).display !== 'none';
			const target = detailShown ? this.#elements.planSearchInput : this.#elements.groupSearchInput;
			if (!target) return;
			event.preventDefault();
			target.focus();
			target.select();
		});
	}

	/**
	 * 示例数据：在当前激活的数据空间里添加「示例方案组」和几个行业示例方案
	 */
	async #addSampleData() {
		const workspace = this.#workbenchData.currentWorkspace;
		if (!workspace) {
			this.#showToast.error('未找到当前数据空间');
			return;
		}
		const button = this.#elements.sampleDataBtn;
		if (button?.dataset.busy === '1') return;
		if (button) { button.dataset.busy = '1'; button.disabled = true; }
		try {
			const result = await addSampleData(workspace.id);
			if (result.created) {
				this.#showToast.success(`已添加示例方案组（${result.plansAdded} 个示例方案）`);
			} else {
				this.#showToast.info('示例数据已存在，已定位到示例方案组');
			}
			// 重新拉取方案组列表（不影响已有数据），再模拟点击选中示例组
			await this.#PlanGroupManager.reload();
			const groupItem = document.querySelector(`.group-item[data-group-id="${result.groupId}"]`);
			groupItem?.click();
		} catch (error) {
			console.error('添加示例数据失败：', error);
			this.#showToast.error('添加示例数据失败：' + (error?.message || error));
		} finally {
			if (button) { button.dataset.busy = '0'; button.disabled = false; }
		}
	}

	#showWorkspace() {
		//隐藏 workbench-container
		this.#elements.workbenchContainer.classList.add('u-hidden');
		//显示 workspace-container
		this.#elements.workspaceContainer.classList.remove('u-hidden');
		this.#elements.workspaceBackdrop?.classList.remove('u-hidden');

		this.#WorkspaceManager.requestPersistence();
	}
	#closeWorkspace() {
		//隐藏 workspace-container
		this.#elements.workspaceContainer.classList.add('u-hidden');
		this.#elements.workspaceBackdrop?.classList.add('u-hidden');
		//显示 workbench-container
		this.#elements.workbenchContainer.classList.remove('u-hidden');
	}
	#showGroupDetail() {
		// 显示groupDetail
		if (this.#elements.groupDetail) {
			//显示div
			this.#elements.groupDetail.style.display = 'flex';
			document.getElementById('workbench-empty')?.classList.add('u-hidden');
		}
	}
	#hideGroupDetail() {
		this.#workbenchData.currentPlanGroup = null;
		this.#workbenchData.currentPlan = null;
		// 隐藏groupDetail
		if (this.#elements.groupDetail) {
			//隐藏div
			this.#elements.groupDetail.style.display = 'none';
			document.getElementById('workbench-empty')?.classList.remove('u-hidden');
		}
		// 清掉隐藏区里的旧组信息：只做 display:none 时，读 DOM 的调试接口仍会读到旧组名。
		if (this.#elements.activeGroupName) this.#elements.activeGroupName.textContent = '方案组详情';
		if (this.#elements.activeGroupUpdatedAt) this.#elements.activeGroupUpdatedAt.textContent = '';
		if (this.#elements.activeGroupPlanCount) this.#elements.activeGroupPlanCount.textContent = '0';
		if (this.#elements.activeGroupDescription) this.#elements.activeGroupDescription.textContent = '暂无描述';
	}
}

// 页面加载完成后初始化工作台
window.addEventListener('DOMContentLoaded', async () => {
	try {
		// 创建并初始化工作台
		const workbench = new Workbench();
		await workbench.initialize();

		// 将工作台实例暴露到全局，方便调试
		window.workbench = workbench;
	} catch (error) {
		console.error('Failed to initialize workbench:', error);
		alert('工作台初始化失败，请刷新页面重试-2');
	}
});
