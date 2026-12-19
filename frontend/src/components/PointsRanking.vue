<template>
  <div class="points-ranking" :class="{ 'points-ranking-mobile': isMobileLayout }">
    <!-- 手机端：排名卡片列表（只保留昵称、设备、积分） -->
    <ol v-if="isMobileLayout" class="ranking-list">
      <li v-for="(row, index) in sortedRanking" :key="rowKey(row, index)" class="ranking-row" :class="rowClass(index)">
        <span class="ranking-rank" :class="rankBadgeClass(index)">{{ index + 1 }}</span>
        <span class="ranking-avatar" :style="{ background: avatarColor(row) }">{{ avatarChar(row) }}</span>
        <div class="ranking-main">
          <div class="ranking-name">{{ row.nickname || '未命名' }}</div>
          <div class="ranking-device">{{ row.device || '未填写设备' }}</div>
          <div class="ranking-bar" aria-hidden="true">
            <span :style="{ width: barWidth(row) }"></span>
          </div>
        </div>
        <div class="ranking-points">
          <strong>{{ row.points ?? 0 }}</strong>
          <span>积分</span>
        </div>
      </li>
    </ol>

    <!-- 桌面端：表格 -->
    <el-table v-else :data="sortedRanking" class="ranking-table" :row-class-name="rowClassName">
      <el-table-column type="index" label="#" width="72">
        <template #default="scope">
          <span class="ranking-rank ranking-rank-sm" :class="rankBadgeClass(scope.$index)">
            {{ scope.$index + 1 }}
          </span>
        </template>
      </el-table-column>
      <el-table-column prop="nickname" label="昵称" min-width="180">
        <template #default="scope">
          <div class="ranking-identity">
            <span class="ranking-avatar ranking-avatar-sm" :style="{ background: avatarColor(scope.row) }">
              {{ avatarChar(scope.row) }}
            </span>
            <span class="ranking-identity-name">{{ scope.row.nickname || '未命名' }}</span>
          </div>
        </template>
      </el-table-column>
      <el-table-column v-if="props.isAppList" label="手机号" min-width="150">
        <template #default="scope">{{ phoneOf(scope.row) || '—' }}</template>
      </el-table-column>
      <el-table-column v-if="!props.isAppList" label="微信号" min-width="170">
        <template #default="scope">{{ wechatIdOf(scope.row) || '—' }}</template>
      </el-table-column>
      <el-table-column v-if="props.isAppList" label="微信号" min-width="150">
        <template #default="scope">{{ wechatIdOf(scope.row) || '—' }}</template>
      </el-table-column>
      <el-table-column prop="device" label="设备" min-width="120">
        <template #default="scope">{{ scope.row.device || '—' }}</template>
      </el-table-column>
      <el-table-column prop="points" label="积分" width="110">
        <template #default="scope">
          <span class="ranking-points-value">{{ scope.row.points ?? 0 }}</span>
        </template>
      </el-table-column>
      <el-table-column v-if="props.showCash" prop="cash" label="现金" width="100">
        <template #default="scope">
          {{ scope.row.cash == null || scope.row.cash === '' ? '—' : `¥${scope.row.cash}` }}
        </template>
      </el-table-column>
      <el-table-column label="更新时间" min-width="160">
        <template #default="scope">{{ props.formatDate(scope.row.report_time) }}</template>
      </el-table-column>
    </el-table>
  </div>
</template>

<script setup>
import { computed } from 'vue'
import { useViewport } from '../composables/useViewport'
import { avatarChar, avatarColor } from '../utils/user'

const props = defineProps({
  ranking: {
    type: Array,
    default: () => [],
  },
  isAppList: {
    type: Boolean,
    default: false,
  },
  showCash: {
    type: Boolean,
    default: true,
  },
  formatDate: {
    type: Function,
    required: true,
  },
})

const { isMobile: isMobileViewport } = useViewport({ mobileMax: 768 })
const isMobileLayout = computed(() => isMobileViewport.value)

const sortedRanking = computed(() => {
  const rows = Array.isArray(props.ranking) ? [...props.ranking] : []
  return rows.sort((a, b) => {
    const ap = Number(a?.points) || 0
    const bp = Number(b?.points) || 0
    if (bp !== ap) return bp - ap
    const ac = Number(a?.cash) || 0
    const bc = Number(b?.cash) || 0
    return bc - ac
  })
})

const maxPoints = computed(() => sortedRanking.value.reduce((max, row) => Math.max(max, Number(row?.points) || 0), 0))

function rowKey(row, index) {
  return `${row?.wechat_id || row?.phone || 'row'}-${index}`
}

function rankBadgeClass(index) {
  if (index === 0) return 'is-gold'
  if (index === 1) return 'is-silver'
  if (index === 2) return 'is-bronze'
  return ''
}

function rowClass(index) {
  return index < 3 ? 'is-top' : ''
}

function rowClassName({ rowIndex }) {
  return rowIndex < 3 ? 'is-top-row' : ''
}

function barWidth(row) {
  const points = Number(row?.points) || 0
  const max = maxPoints.value
  if (points <= 0 || max <= 0) return '0%'
  return `${Math.max(6, Math.min(100, (points / max) * 100))}%`
}

function isPhoneLike(value) {
  return /^1[3-9]\d{9}$/.test(String(value || '').trim())
}

function phoneOf(row) {
  const phone = String(row?.phone || '').trim()
  if (phone) return phone
  const wid = String(row?.wechat_id || '').trim()
  return isPhoneLike(wid) ? wid : ''
}

function wechatIdOf(row) {
  const wid = String(row?.wechat_id || '').trim()
  if (!wid || isPhoneLike(wid)) return ''
  return wid
}
</script>

<style scoped>
.points-ranking {
  min-width: 0;
}

/* ---------- 手机端排名列表 ---------- */
.ranking-list {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.ranking-row {
  display: grid;
  grid-template-columns: auto auto minmax(0, 1fr) auto;
  align-items: center;
  column-gap: 10px;
  padding: 10px 12px;
  border-radius: 16px;
  background: rgba(255, 255, 255, 0.74);
  box-shadow: inset 0 0 0 1px rgba(236, 221, 199, 0.82);
}

.ranking-row.is-top {
  background: linear-gradient(135deg, rgba(255, 246, 228, 0.98), rgba(255, 251, 245, 0.92));
  box-shadow: inset 0 0 0 1px rgba(231, 202, 163, 0.9);
}

.ranking-rank {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 26px;
  height: 26px;
  border-radius: 999px;
  color: #8b6b45;
  font-size: 13px;
  font-weight: 800;
  font-variant-numeric: tabular-nums;
  background: rgba(240, 228, 210, 0.72);
}

.ranking-rank-sm {
  width: 24px;
  height: 24px;
  font-size: 12px;
}

.ranking-rank.is-gold {
  background: linear-gradient(135deg, #f8d38d, #d99a3f);
  color: #7a4a10;
  box-shadow: 0 4px 10px rgba(216, 154, 60, 0.32);
}

.ranking-rank.is-silver {
  background: linear-gradient(135deg, #eef1f5, #b6bfca);
  color: #475569;
  box-shadow: 0 4px 10px rgba(148, 163, 184, 0.28);
}

.ranking-rank.is-bronze {
  background: linear-gradient(135deg, #f3cfae, #c98a52);
  color: #6b3f1d;
  box-shadow: 0 4px 10px rgba(201, 138, 82, 0.28);
}

.ranking-avatar {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex: 0 0 auto;
  width: 34px;
  height: 34px;
  border-radius: 12px;
  color: #fff;
  font-size: 14px;
  font-weight: 700;
  text-transform: uppercase;
  box-shadow: 0 5px 12px rgba(58, 43, 26, 0.16);
}

.ranking-avatar-sm {
  width: 28px;
  height: 28px;
  border-radius: 10px;
  font-size: 12px;
  box-shadow: 0 4px 10px rgba(58, 43, 26, 0.14);
}

.ranking-main {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}

.ranking-name {
  color: #2f2418;
  font-size: 15px;
  font-weight: 700;
  line-height: 1.35;
  overflow-wrap: anywhere;
}

.ranking-device {
  color: #a18461;
  font-size: 12px;
  line-height: 1.3;
  overflow-wrap: anywhere;
}

.ranking-bar {
  margin-top: 5px;
  height: 4px;
  border-radius: 999px;
  background: rgba(231, 202, 163, 0.42);
  overflow: hidden;
}

.ranking-bar span {
  display: block;
  height: 100%;
  border-radius: 999px;
  background: linear-gradient(90deg, #f0c37c, #d89a3c);
}

.ranking-points {
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  gap: 1px;
  line-height: 1.1;
  white-space: nowrap;
}

.ranking-points strong {
  color: #a16207;
  font-size: 18px;
  font-weight: 800;
  font-variant-numeric: tabular-nums;
}

.ranking-points span {
  color: #b08a5b;
  font-size: 11px;
  font-weight: 600;
}

/* ---------- 桌面端表格 ---------- */
.ranking-table {
  width: 100%;
  --el-table-border-color: rgba(236, 221, 199, 0.92);
  --el-table-header-bg-color: rgba(255, 248, 238, 0.96);
  --el-table-tr-bg-color: rgba(255, 253, 249, 0.96);
  --el-table-row-hover-bg-color: rgba(255, 245, 229, 0.92);
  --el-table-text-color: #57412d;
  --el-table-header-text-color: #8b5e34;
}

.ranking-table :deep(.el-table__inner-wrapper::before) {
  display: none;
}

.ranking-table :deep(th.el-table__cell) {
  font-weight: 700;
}

.ranking-table :deep(.el-table__cell) {
  padding: 12px 0;
}

.ranking-table :deep(.el-table__row.is-top-row > td.el-table__cell) {
  background: linear-gradient(90deg, rgba(255, 246, 228, 0.96), rgba(255, 251, 245, 0.72));
}

.ranking-table :deep(.el-table__row.is-top-row:hover > td.el-table__cell) {
  background: linear-gradient(90deg, rgba(255, 242, 220, 0.98), rgba(255, 249, 240, 0.84));
}

.ranking-identity {
  display: flex;
  align-items: center;
  gap: 10px;
  min-width: 0;
}

.ranking-identity-name {
  color: #2f2418;
  font-weight: 700;
  overflow-wrap: anywhere;
}

.ranking-points-value {
  color: #a16207;
  font-weight: 800;
  font-variant-numeric: tabular-nums;
}

@media (max-width: 768px) {
  .ranking-row {
    column-gap: 9px;
    padding: 9px 11px;
  }

  .ranking-avatar {
    width: 32px;
    height: 32px;
    border-radius: 11px;
    font-size: 13px;
  }

  .ranking-points strong {
    font-size: 17px;
  }
}
</style>
