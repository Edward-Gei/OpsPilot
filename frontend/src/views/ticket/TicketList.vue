<script setup lang="ts">
// 工单中心（V2）：选模板提交 → 审批 → 执行，全程快照留痕
// 无草稿态：提交即生效；行操作仅 详情 + 撤回（审批中且本人创建且模板允许）
import { cloneVNode, h, isVNode, onMounted, reactive, ref, shallowRef } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { message } from 'ant-design-vue'
import dayjs, { type Dayjs } from 'dayjs'
import {
  EyeOutlined,
  FileDoneOutlined,
  PlusOutlined,
  RollbackOutlined,
  SearchOutlined,
  ThunderboltOutlined,
} from '@ant-design/icons-vue'
import * as ticketApi from '@/api/ticket'
import { makeResizable, onResizeColumn } from '@/utils/table'
import { useUserStore } from '@/stores/user'
import { fmtTime, statusMeta } from './meta'
import { execStatusMeta } from '@/views/execution/meta'
import TicketWizard from './TicketWizard.vue'
import TicketDetailDrawer from './TicketDetailDrawer.vue'

const userStore = useUserStore()
const route = useRoute()
const router = useRouter()
const canWrite = userStore.hasPerm('ticket:write')

/** 是否本人创建（撤回为对象级权限，管理员也不例外） */
function isMine(row: ticketApi.TicketBrief): boolean {
  return row.creator_id === userStore.userInfo?.id
}

// ---------- 列表 ----------
const loading = ref(false)
const items = ref<ticketApi.TicketBrief[]>([])
const total = ref(0)
const presetDays = [7, 30, 90] as const
type RelativeDays = typeof presetDays[number]
const defaultDays = 30
const relativeDays = ref<RelativeDays | null>(defaultDays)
const rangeOpen = ref(false)
const dateTimeFormat = 'YYYY-MM-DD HH:mm:ss'
function relativeRange(days: RelativeDays, endAdvance = 0) {
  const now = dayjs()
  return [now.subtract(days, 'day').format(dateTimeFormat), now.add(endAdvance, 'second').format(dateTimeFormat)]
}

function buildRangePresets() {
  const now = dayjs()
  return presetDays.map(days => ({
    label: h('span', { 'data-range-days': days }, `最近 ${days} 天`),
    value: [now.subtract(days, 'day'), now] as [Dayjs, Dayjs],
  }))
}

const rangePresets = shallowRef(buildRangePresets())
function onRangeOpenChange(open: boolean) {
  if (open) rangePresets.value = buildRangePresets()
}
const query = reactive({
  page: 1,
  page_size: 20,
  keyword: '',
  combined_status: undefined as string | undefined,
  has_execution: false,
  execution_active: false,
  // 创建时间范围：[开始, 结束]，精确到秒（YYYY-MM-DD HH:mm:ss）
  range: relativeRange(defaultDays) as string[] | null,
})
const appliedKeyword = ref('')

const combinedStatusOptions = [
  {
    label: '工单状态',
    options: (['approving', 'rejected', 'cancelled'] as const).map((value) => ({
      label: statusMeta[value].text,
      value: `ticket:${value}`,
    })),
  },
  {
    label: '执行状态',
    options: (['queued', 'running', 'paused', 'success', 'failed', 'terminated', 'interrupted'] as const).map((value) => ({
      label: execStatusMeta[value].text,
      value: `execution:${value}`,
    })),
  },
]
/** 只恢复本人在当前标签页已应用的查询，损坏数据不影响列表入口。 */
function restoreQuery() {
  const userId = userStore.userInfo?.id
  if (!userId) return
  try {
    const saved = JSON.parse(sessionStorage.getItem(`opspilot:ticket-list:${userId}`) || 'null')
    if (!saved || !Number.isInteger(saved.page) || saved.page < 1 ||
        !Number.isInteger(saved.page_size) || saved.page_size < 1 || saved.page_size > 100 ||
        typeof saved.keyword !== 'string' ||
        (saved.combined_status != null && typeof saved.combined_status !== 'string') ||
        typeof saved.has_execution !== 'boolean' || typeof saved.execution_active !== 'boolean' ||
        !(saved.range === null || (Array.isArray(saved.range) && (saved.range.length === 0 ||
          (saved.range.length === 2 && saved.range.every((value: unknown) => typeof value === 'string'))))) ||
        typeof saved.using_default_range !== 'boolean') return
    Object.assign(query, {
      page: saved.page, page_size: saved.page_size, keyword: saved.keyword,
      combined_status: saved.combined_status || undefined,
      has_execution: saved.has_execution, execution_active: saved.execution_active,
      range: saved.range,
    })
    appliedKeyword.value = saved.keyword
    // 旧缓存只能识别默认范围。手选日期可能刚好与某个快捷项相同。
    relativeDays.value = presetDays.find(days => days === saved.relative_range_days)
      ?? (saved.using_default_range ? defaultDays : null)
    if (relativeDays.value !== null) {
      const range = relativeRange(relativeDays.value)
      // 起点日期随本地日历日推进，不受提交后结束时间多一秒跨日的影响。
      if (saved.range?.[0]?.slice(0, 10) !== range[0]?.slice(0, 10)) query.page = 1
      query.range = range
    }
  } catch { /* 当前浏览器禁止存储或缓存损坏时使用默认筛选。 */ }
}

function saveQuery() {
  const userId = userStore.userInfo?.id
  if (!userId) return
  try {
    sessionStorage.setItem(`opspilot:ticket-list:${userId}`, JSON.stringify({
      page: query.page, page_size: query.page_size, keyword: appliedKeyword.value,
      combined_status: query.combined_status, has_execution: query.has_execution,
      execution_active: query.execution_active, range: query.range,
      using_default_range: relativeDays.value === defaultDays,
      relative_range_days: relativeDays.value,
    }))
  } catch { /* 缓存不可用时仍允许正常查询。 */ }
}

// 操作列固定右侧，其余列可拖拽调宽
const columns = ref(makeResizable([
  { title: '工单号', dataIndex: 'ticket_no', key: 'ticket_no', width: 150 },
  { title: '标题（模板名）', dataIndex: 'title', key: 'title', width: 200, ellipsis: true },
  { title: '作业主机', key: 'job_host', width: 130, ellipsis: true },
  { title: '状态', key: 'status', width: 140 },
  { title: '提交人', dataIndex: 'creator_name', key: 'creator_name', width: 110, ellipsis: true },
  { title: '提交时间', key: 'submitted', width: 155 },
  { title: '完成时间', key: 'finished', width: 155 },
  { title: '操作', key: 'action', width: 171, fixed: 'right' as const },
]))

/** 拉取工单列表（keyword 匹配可见业务列） */
async function loadList() {
  saveQuery()
  loading.value = true
  try {
    const data = await ticketApi.listTickets({
      page: query.page,
      page_size: query.page_size,
      keyword: appliedKeyword.value || undefined,
      status: query.combined_status?.startsWith('ticket:') ? query.combined_status.slice(7) : undefined,
      execution_status: query.combined_status?.startsWith('execution:') ? query.combined_status.slice(10) : undefined,
      has_execution: query.has_execution || undefined,
      execution_active: query.execution_active || undefined,
      start: query.range?.[0] || undefined,
      end: query.range?.[1] || undefined,
    })
    items.value = data.items
    total.value = data.total
  } finally {
    loading.value = false
  }
}

// ---------- 横幅统计（全局口径，page_size=1 只取 total） ----------
const stats = reactive({ all: 0, approving: 0, running: 0, success: 0 })

async function loadStats() {
  const [all, approving, running, success] = await Promise.all([
    ticketApi.listTickets({ page: 1, page_size: 1 }),
    ticketApi.listTickets({ page: 1, page_size: 1, status: 'approving' }),
    ticketApi.listTickets({ page: 1, page_size: 1, status: 'running' }),
    ticketApi.listTickets({ page: 1, page_size: 1, status: 'success' }),
  ])
  stats.all = all.total
  stats.approving = approving.total
  stats.running = running.total
  stats.success = success.total
}

/** 列表 + 统计一起刷新（变更操作后调用） */
function refreshAll() {
  loadList()
  loadStats()
}

function onSearch() {
  appliedKeyword.value = query.keyword
  onFilterChange()
}

function onFilterChange() {
  query.page = 1
  loadList()
}

function onRangeChange() {
  relativeDays.value = null
  onFilterChange()
}

/** 手选相同日期时，日期组件只发 calendarChange。 */
function onCalendarRangeChange(range: string[] | null) {
  if (relativeDays.value !== null && range?.[0] === query.range?.[0] && range?.[1] === query.range?.[1]) {
    onRangeChange()
  }
}

function applyRangePreset(days: RelativeDays) {
  relativeDays.value = days
  query.range = relativeRange(days)
  rangeOpen.value = false
  onFilterChange()
}

/** 在 Ant 的通用日期事件触发前识别快捷项，保留原生侧栏布局。 */
function renderRangePanel(panel: Parameters<typeof isVNode>[0]) {
  return isVNode(panel) ? cloneVNode(panel, { onClickCapture: onRangePanelClick }) : panel
}

function onRangePanelClick(event: MouseEvent) {
  if (!(event.target instanceof Element)) return
  const label = event.target.closest('li')?.querySelector<HTMLElement>('[data-range-days]')
  const days = presetDays.find(days => days === Number(label?.dataset.rangeDays))
  if (days === undefined) return
  event.stopPropagation()
  applyRangePreset(days)
}

/** 提交成功时推进相对范围，保留固定日期和已清空状态。 */
function onTicketCreated() {
  if (relativeDays.value !== null) {
    query.range = relativeRange(relativeDays.value, 1)
  }
  query.page = 1
  refreshAll()
}

function onPageChange(page: number, pageSize: number) {
  query.page = page
  query.page_size = pageSize
  loadList()
}

// ---------- 提交向导（选模板 → 填参数 → 提交） ----------
const wizardOpen = ref(false)

// ---------- 详情抽屉 ----------
const detailOpen = ref(false)
const detailId = ref<number | null>(null)

function openDetail(row: ticketApi.TicketBrief) {
  detailId.value = row.id
  detailOpen.value = true
}

function openExecution(row: ticketApi.TicketBrief) {
  if (row.execution) {
    router.push({ name: 'execution-detail', params: { id: row.execution.id } })
  }
}

// ---------- 撤回（仅创建人、审批中；模板禁止撤回时后端 42201） ----------
async function onCancel(row: ticketApi.TicketBrief) {
  try {
    await ticketApi.cancelTicket(row.id)
    message.success('工单已撤回')
    refreshAll()
  } catch {
    /* 42201 模板禁止撤回等提示由拦截器统一弹出 */
  }
}

onMounted(() => {
  restoreQuery()
  let usedRouteQuery = false
  const newFilter = ['keyword', 'execution_status', 'has_execution', 'execution_active']
    .some((key) => typeof route.query[key] === 'string')
  if (newFilter) {
    Object.assign(query, { page: 1, page_size: 20, keyword: '', combined_status: undefined,
      has_execution: false, execution_active: false, range: relativeRange(defaultDays) })
    appliedKeyword.value = ''
    relativeDays.value = defaultDays
    usedRouteQuery = true
  }
  // 全局搜索跳转：?keyword= 带入搜索框自动过滤，随后清掉 query 避免刷新残留（SEARCH-04）
  const qkw = route.query.keyword
  if (typeof qkw === 'string') {
    query.keyword = qkw
    appliedKeyword.value = qkw
  }
  const executionStatus = route.query.execution_status
  if (typeof executionStatus === 'string') {
    query.combined_status = executionStatus ? `execution:${executionStatus}` : undefined
  }
  if (typeof route.query.has_execution === 'string') {
    query.has_execution = route.query.has_execution === 'true'
  }
  if (typeof route.query.execution_active === 'string') {
    query.execution_active = route.query.execution_active === 'true'
  }
  // 站内通知跳转：?id={工单id} 自动打开详情抽屉，随后清掉 query 避免刷新重复弹出
  const qid = Number(route.query.id)
  if (qid > 0) {
    detailId.value = qid
    detailOpen.value = true
    usedRouteQuery = true
  }
  if (usedRouteQuery) {
    router.replace({ path: route.path })
  }
  refreshAll()
})
</script>

<template>
  <div>
    <!-- 彩色横幅：页面标识 + 全局统计（与 M1 页面同构） -->
    <div class="op-hero op-hero--rose">
      <div class="op-hero-icon"><FileDoneOutlined /></div>
      <div>
        <div class="op-hero-title">工单中心</div>
        <div class="op-hero-sub">基于模板提交工单：填参数即可，规则由模板统一定义</div>
      </div>
      <div class="op-hero-extra">
        <div class="op-hero-stat"><b>{{ stats.all }}</b><span>总工单</span></div>
        <div class="op-hero-stat"><b>{{ stats.approving }}</b><span>审批中</span></div>
        <div class="op-hero-stat"><b>{{ stats.running }}</b><span>执行中</span></div>
        <div class="op-hero-stat"><b>{{ stats.success }}</b><span>成功</span></div>
      </div>
    </div>

    <!-- 工具栏 -->
    <div class="toolbar">
      <a-input
        v-model:value="query.keyword"
        placeholder="搜索工单"
        class="kw"
        allow-clear
        @press-enter="onSearch"
        @change="(event: Event) => event.type === 'click' && onSearch()"
      >
        <template #prefix><SearchOutlined /></template>
      </a-input>
      <a-select
        v-model:value="query.combined_status"
        placeholder="状态"
        class="status-sel"
        allow-clear
        :options="combinedStatusOptions"
        @change="onFilterChange"
      />
      <a-range-picker
        v-model:value="query.range"
        v-model:open="rangeOpen"
        show-time
        :value-format="dateTimeFormat"
        class="range"
        :placeholder="['创建开始时间', '创建结束时间']"
        :presets="rangePresets"
        :panel-render="renderRangePanel"
        @open-change="onRangeOpenChange"
        @change="onRangeChange"
        @calendar-change="onCalendarRangeChange"
      />
      <a-button v-if="canWrite" type="primary" class="create-btn" @click="wizardOpen = true">
        <PlusOutlined />提交工单
      </a-button>
    </div>

    <!-- 列表 -->
    <a-table
      :columns="columns"
      :data-source="items"
      :loading="loading"
      row-key="id"
      bordered
      :scroll="{ x: 1550 }"
      @resize-column="onResizeColumn"
      :pagination="{
        current: query.page,
        pageSize: query.page_size,
        total,
        showSizeChanger: true,
        showQuickJumper: true,
        showTotal: (t: number) => `共 ${t} 个工单`,
        onChange: onPageChange,
      }"
    >
      <template #bodyCell="{ column, record }">
        <template v-if="column.key === 'job_host'">{{ record.job_host_name || '—' }}</template>
        <template v-else-if="column.key === 'status'">
          <a-tag :color="statusMeta[record.status as ticketApi.TicketStatus]?.color">
            {{ statusMeta[record.status as ticketApi.TicketStatus]?.text || record.status }}
          </a-tag>
        </template>
        <template v-else-if="column.key === 'submitted'">{{ fmtTime(record.submitted_at) }}</template>
        <template v-else-if="column.key === 'finished'">{{ fmtTime(record.finished_at) }}</template>
        <template v-else-if="column.key === 'action'">
          <a-space>
            <a-button size="small" class="op-btn-cyan" @click="openDetail(record as ticketApi.TicketBrief)">
              <EyeOutlined />
              详情
            </a-button>
            <a-button
              v-if="record.execution && userStore.hasPerm('execution:read')"
              size="small"
              class="op-btn-cyan"
              @click="openExecution(record as ticketApi.TicketBrief)"
            >
              <ThunderboltOutlined />执行详情
            </a-button>
            <!-- 审批中：仅创建人可撤回（模板 allow_withdraw=false 时后端拒绝） -->
            <a-popconfirm
              v-if="record.status === 'approving' && isMine(record as ticketApi.TicketBrief)"
              title="确认撤回该工单？"
              @confirm="onCancel(record as ticketApi.TicketBrief)"
            >
              <a-button size="small" class="op-btn-orange"><RollbackOutlined />撤回</a-button>
            </a-popconfirm>
          </a-space>
        </template>
      </template>
    </a-table>

    <!-- 提交向导 + 详情抽屉 -->
    <TicketWizard v-model:open="wizardOpen" @saved="onTicketCreated" />
    <TicketDetailDrawer v-model:open="detailOpen" :ticket-id="detailId" />
  </div>
</template>

<style scoped>
.toolbar {
  display: flex;
  flex-wrap: wrap;
  gap: 10px;
  margin-bottom: 16px;
}
.kw {
  width: 220px;
}
.status-sel {
  width: 120px;
}
.range {
  width: 400px;
}
.create-btn {
  margin-left: auto;
}
</style>
