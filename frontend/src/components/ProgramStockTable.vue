<template>
  <div class="dialog-panel stock-table-panel">
    <div class="stock-section-title-row">
      <div class="stock-section-title">当前在架商品</div>
      <div class="stock-section-hint">
        按最高积分 {{ props.stockMaxUserPoints
        }}{{
          props.stockMaxUserCash != null ? ` / 现金 ¥${props.formatMoney(props.stockMaxUserCash)}` : ''
        }}判断：可兑换优先，不可兑换靠后
      </div>
    </div>

    <!-- 手机端：商品卡片列表 -->
    <div v-if="isMobileLayout" class="stock-product-list">
      <article
        v-for="product in props.sortedStockProducts"
        :key="product.product_id || product.product_name"
        class="stock-product-card"
        :class="props.stockRowClassName({ row: product })"
      >
        <div class="stock-product-thumb-wrap">
          <el-image
            v-if="product.image_url"
            :src="product.image_url"
            :alt="product.product_name || '商品图片'"
            fit="cover"
            class="stock-product-thumb"
            :preview-src-list="[product.image_url]"
            preview-teleported
          />
          <span v-else class="stock-product-thumb stock-product-thumb-empty">无图</span>
        </div>
        <div class="stock-product-main">
          <div class="stock-product-name">{{ product.product_name || '未命名商品' }}</div>
          <div class="stock-product-tags">
            <span
              class="stock-product-tag"
              :class="props.isProductRedeemable(product) ? 'is-redeemable' : 'is-blocked'"
            >
              {{ props.isProductRedeemable(product) ? '可兑换' : props.getRedeemBlockedLabel(product) }}
            </span>
            <span class="stock-product-tag" :class="product.stock > 0 ? 'is-stock' : 'is-out'">
              库存 {{ product.stock ?? 0 }}
            </span>
          </div>
          <div class="stock-product-meta">
            <span class="stock-product-price">{{ props.formatProductPrice(product) }}</span>
            <span class="stock-product-gap" :class="props.isProductRedeemable(product) ? 'is-ok' : 'is-short'">
              {{ props.formatPointsGap(product) }}
            </span>
          </div>
        </div>
      </article>
      <el-empty v-if="!props.sortedStockProducts.length" description="暂无在架商品" :image-size="60" />
    </div>

    <!-- 桌面端：表格 -->
    <el-table
      v-else
      :data="props.sortedStockProducts"
      stripe
      class="showcase-dialog-table stock-product-table"
      :row-class-name="props.stockRowClassName"
    >
      <el-table-column label="图片" width="96">
        <template #default="scope">
          <el-image
            v-if="scope.row.image_url"
            :src="scope.row.image_url"
            :alt="scope.row.product_name || '商品图片'"
            fit="cover"
            class="product-thumb"
            :preview-src-list="[scope.row.image_url]"
            preview-teleported
          />
          <span v-else class="empty-text">无图</span>
        </template>
      </el-table-column>
      <el-table-column prop="product_name" label="商品名称" min-width="280">
        <template #default="scope">
          <div class="stock-product-name-cell">
            <span>{{ scope.row.product_name || '未命名商品' }}</span>
            <el-tag v-if="props.isProductRedeemable(scope.row)" size="small" type="success" effect="light" round>
              可兑换
            </el-tag>
            <el-tag v-else size="small" type="info" effect="plain" round>
              {{ props.getRedeemBlockedLabel(scope.row) }}
            </el-tag>
          </div>
        </template>
      </el-table-column>
      <el-table-column label="兑换价格" min-width="150">
        <template #default="scope">
          {{ props.formatProductPrice(scope.row) }}
        </template>
      </el-table-column>
      <el-table-column prop="stock" label="库存" width="100">
        <template #default="scope">
          <el-tag :type="scope.row.stock > 0 ? 'success' : 'danger'">{{ scope.row.stock }}</el-tag>
        </template>
      </el-table-column>
      <el-table-column label="差额" width="140">
        <template #default="scope">
          <span class="stock-points-gap" :class="props.isProductRedeemable(scope.row) ? 'is-ok' : 'is-short'">
            {{ props.formatPointsGap(scope.row) }}
          </span>
        </template>
      </el-table-column>
    </el-table>
  </div>
</template>

<script setup>
import { computed } from 'vue'
import { useViewport } from '../composables/useViewport'

const props = defineProps({
  stockMaxUserPoints: { type: Number, default: 0 },
  stockMaxUserCash: { type: Number, default: null },
  sortedStockProducts: { type: Array, default: () => [] },
  formatMoney: { type: Function, required: true },
  formatProductPrice: { type: Function, required: true },
  isProductRedeemable: { type: Function, required: true },
  getRedeemBlockedLabel: { type: Function, required: true },
  formatPointsGap: { type: Function, required: true },
  stockRowClassName: { type: Function, required: true },
})

const { isMobile: isMobileViewport } = useViewport({ mobileMax: 768 })
const isMobileLayout = computed(() => isMobileViewport.value)
</script>

<style scoped>
.dialog-panel {
  padding: 16px 16px 14px;
  border-radius: 20px;
  background: linear-gradient(180deg, rgba(255, 251, 245, 0.96), rgba(255, 247, 235, 0.94));
  box-shadow: inset 0 0 0 1px rgba(235, 220, 194, 0.88);
}

.stock-section-title {
  margin-bottom: 12px;
  color: #7b5a37;
  font-size: 14px;
  font-weight: 700;
}

.stock-section-title-row {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 12px;
  margin-bottom: 12px;
}

.stock-section-title-row .stock-section-title {
  margin-bottom: 0;
}

.stock-section-hint {
  color: #9b7e5c;
  font-size: 12px;
  line-height: 1.4;
  text-align: right;
}

.stock-product-name-cell {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
}

.stock-points-gap {
  font-size: 12px;
  font-weight: 700;
}

.stock-points-gap.is-ok {
  color: #15803d;
}

.stock-points-gap.is-short {
  color: #b45309;
}

/* ---------- 手机端商品卡片 ---------- */
.stock-product-list {
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.stock-product-card {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr);
  align-items: stretch;
  column-gap: 12px;
  padding: 10px;
  border-radius: 16px;
  background: rgba(255, 255, 255, 0.78);
  box-shadow: inset 0 0 0 1px rgba(236, 221, 199, 0.82);
}

.stock-product-card.stock-row-redeemable {
  background: linear-gradient(135deg, rgba(236, 253, 243, 0.96), rgba(255, 255, 255, 0.86));
  box-shadow: inset 0 0 0 1px rgba(167, 243, 208, 0.92);
}

.stock-product-card.stock-row-locked {
  background: linear-gradient(135deg, rgba(255, 247, 237, 0.96), rgba(255, 255, 255, 0.86));
  box-shadow: inset 0 0 0 1px rgba(253, 230, 138, 0.9);
}

.stock-product-card.stock-row-out {
  background: rgba(248, 250, 252, 0.9);
  box-shadow: inset 0 0 0 1px rgba(226, 232, 240, 0.9);
}

.stock-product-thumb-wrap {
  flex: 0 0 auto;
}

.stock-product-thumb {
  width: 62px;
  height: 62px;
  border-radius: 14px;
  box-shadow: 0 6px 14px rgba(126, 98, 63, 0.14);
}

.stock-product-thumb-empty {
  display: flex;
  align-items: center;
  justify-content: center;
  background: rgba(250, 240, 224, 0.9);
  color: #9b7e5c;
  font-size: 12px;
  box-shadow: none;
}

.stock-product-main {
  display: flex;
  flex-direction: column;
  gap: 6px;
  min-width: 0;
}

.stock-product-name {
  color: #2f2418;
  font-size: 14px;
  font-weight: 700;
  line-height: 1.4;
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
  overflow-wrap: anywhere;
}

.stock-product-tags {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}

.stock-product-tag {
  display: inline-flex;
  align-items: center;
  padding: 3px 8px;
  border-radius: 999px;
  font-size: 11px;
  font-weight: 700;
  line-height: 1.4;
}

.stock-product-tag.is-redeemable {
  background: rgba(220, 252, 231, 0.95);
  color: #15803d;
}

.stock-product-tag.is-blocked {
  background: rgba(254, 243, 199, 0.95);
  color: #b45309;
}

.stock-product-tag.is-stock {
  background: rgba(255, 244, 221, 0.95);
  color: #8b5e34;
}

.stock-product-tag.is-out {
  background: rgba(241, 245, 249, 0.95);
  color: #94a3b8;
}

.stock-product-meta {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 8px;
  margin-top: auto;
}

.stock-product-price {
  color: #a16207;
  font-size: 13px;
  font-weight: 800;
  font-variant-numeric: tabular-nums;
  overflow-wrap: anywhere;
}

.stock-product-gap {
  flex: 0 0 auto;
  font-size: 12px;
  font-weight: 700;
  white-space: nowrap;
}

.stock-product-gap.is-ok {
  color: #15803d;
}

.stock-product-gap.is-short {
  color: #b45309;
}

.stock-product-table :deep(.stock-row-redeemable > td.el-table__cell) {
  background: rgba(220, 252, 231, 0.55) !important;
}

.stock-product-table :deep(.stock-row-locked > td.el-table__cell) {
  background: rgba(255, 247, 237, 0.5) !important;
}

.stock-product-table :deep(.stock-row-out > td.el-table__cell) {
  background: rgba(248, 250, 252, 0.85) !important;
  color: #94a3b8;
}

.stock-product-table :deep(.stock-row-redeemable:hover > td.el-table__cell) {
  background: rgba(187, 247, 208, 0.72) !important;
}

.stock-product-table :deep(.stock-row-locked:hover > td.el-table__cell) {
  background: rgba(254, 243, 199, 0.7) !important;
}

.stock-table-panel {
  padding-top: 12px;
}

.showcase-dialog-table :deep(.el-table) {
  --el-table-border-color: rgba(236, 221, 199, 0.92);
  --el-table-header-bg-color: rgba(255, 248, 238, 0.96);
  --el-table-tr-bg-color: rgba(255, 253, 249, 0.96);
  --el-table-row-hover-bg-color: rgba(255, 245, 229, 0.92);
  --el-table-text-color: #57412d;
  --el-table-header-text-color: #8b5e34;
}

.showcase-dialog-table :deep(.el-table__inner-wrapper::before) {
  display: none;
}

.showcase-dialog-table :deep(th.el-table__cell) {
  font-weight: 700;
}

.showcase-dialog-table :deep(.el-table__cell) {
  padding: 14px 0;
}

.product-thumb {
  width: 62px;
  height: 62px;
  border-radius: 16px;
  box-shadow: 0 6px 16px rgba(126, 98, 63, 0.12);
}

@media (max-width: 768px) {
  .stock-section-title-row {
    flex-direction: column;
  }

  .stock-section-hint {
    text-align: left;
  }

  .showcase-dialog-table {
    width: 100%;
  }

  .showcase-dialog-table :deep(.el-table) {
    width: 100% !important;
  }

  .showcase-dialog-table :deep(.el-table__body-wrapper) {
    overflow-x: auto;
    -webkit-overflow-scrolling: touch;
  }
}
</style>
