/* eslint-disable vue/one-component-per-file -- the test uses isolated Element Plus stubs. */

import { defineComponent, h } from 'vue'
import { mount } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import ProgramDetailDialog from './ProgramDetailDialog.vue'

function setViewportWidth(width) {
  Object.defineProperty(window, 'innerWidth', {
    configurable: true,
    value: width,
  })
}

const ElementDialogStub = defineComponent({
  name: 'ElDialog',
  props: {
    modelValue: Boolean,
    title: { type: String, default: '' },
  },
  emits: ['update:modelValue'],
  setup(props, { emit, slots }) {
    return () =>
      h('section', { class: 'dialog-stub', 'aria-label': props.title }, [
        h('h2', { class: 'dialog-stub-title' }, props.title),
        h('div', { class: 'dialog-stub-body' }, slots.default?.()),
        h('footer', { class: 'dialog-stub-footer' }, slots.footer?.()),
        h('button', { class: 'dialog-stub-update', onClick: () => emit('update:modelValue', false) }, '模拟关闭'),
      ])
  },
})

const ElementButtonStub = defineComponent({
  props: { disabled: Boolean },
  emits: ['click'],
  setup(props, { attrs, emit, slots }) {
    return () =>
      h('button', { ...attrs, disabled: props.disabled, onClick: (event) => emit('click', event) }, slots.default?.())
  },
})

const ElementEmptyStub = defineComponent({
  props: { description: { type: String, default: '' } },
  setup(props) {
    return () => h('div', { class: 'empty-stub' }, props.description)
  },
})

const ElementSkeletonStub = defineComponent({
  setup() {
    return () => h('div', { class: 'skeleton-stub' }, '加载中')
  },
})

const ElementTableColumnStub = defineComponent({
  props: {
    label: { type: String, default: '' },
  },
  setup(props) {
    return () => h('span', { class: 'column-stub' }, props.label)
  },
})

const passthroughStub = defineComponent({
  inheritAttrs: false,
  setup(_, { attrs, slots }) {
    return () => h('div', attrs, slots.default?.())
  },
})

const detailData = {
  program_id: 'demo-program',
  program_name: '示例小程序',
  is_favorite: true,
  max_user_points: 999,
  tags: ['积分', '热门'],
  note: '详情备注',
  has_stock: true,
  last_update_time: '2026-09-19T10:20:00+08:00',
  ranking: [
    { nickname: '低分用户', wechat_id: 'wx-low', points: 10, cash: 1 },
    { nickname: '高分用户', wechat_id: 'wx-high', points: 100, cash: 2 },
  ],
}

function mountDialog(props = {}) {
  return mount(ProgramDetailDialog, {
    props: {
      modelValue: true,
      detailData,
      formatDate: (value) => `格式化:${value}`,
      ...props,
    },
    global: {
      stubs: {
        ElButton: ElementButtonStub,
        ElDialog: ElementDialogStub,
        ElEmpty: ElementEmptyStub,
        ElSkeleton: ElementSkeletonStub,
        ElTable: passthroughStub,
        ElTableColumn: ElementTableColumnStub,
      },
    },
  })
}

function sectionOrder(wrapper) {
  const classes = ['detail-note-card', 'stock-table-panel', 'detail-tag-card']
  return wrapper
    .findAll('.detail-note-card, .stock-table-panel, .detail-tag-card')
    .map((node) => classes.find((name) => node.classes().includes(name)))
}

describe('ProgramDetailDialog', () => {
  beforeEach(() => {
    setViewportWidth(1200)
  })

  afterEach(() => {
    setViewportWidth(1200)
  })

  it('renders the detail summary, tags, note and ranking count', () => {
    const wrapper = mountDialog()

    expect(wrapper.get('.dialog-stub-title').text()).toBe('示例小程序 - 详情')
    expect(wrapper.text()).toContain('已收藏')
    expect(wrapper.text()).toContain('最高积分 999')
    expect(wrapper.text()).toContain('排行 2')
    expect(wrapper.get('.detail-id-value').text()).toBe('demo-program')
    expect(wrapper.get('.detail-update-value').text()).toContain('格式化:2026-09-19T10:20:00+08:00')
    expect(wrapper.get('.detail-tag-row').text()).toContain('积分')
    expect(wrapper.get('.detail-note-text').text()).toBe('详情备注')
  })

  it('renders the full ranking columns on desktop', () => {
    const wrapper = mountDialog()
    const labels = wrapper.findAll('.column-stub').map((column) => column.text())
    expect(labels).toEqual(['#', '昵称', '微信号', '设备', '积分', '现金', '更新时间'])

    const appWrapper = mountDialog({ isAppList: true })
    const appLabels = appWrapper.findAll('.column-stub').map((column) => column.text())
    expect(appLabels).toEqual(['#', '昵称', '手机号', '微信号', '设备', '积分', '现金', '更新时间'])
  })

  it('renders a ranked list instead of table columns on a mobile viewport', () => {
    setViewportWidth(390)
    const wrapper = mountDialog()

    expect(wrapper.find('.points-ranking-mobile').exists()).toBe(true)
    expect(wrapper.findAll('.column-stub')).toHaveLength(0)

    const rows = wrapper.findAll('.ranking-row')
    expect(rows).toHaveLength(2)
    expect(rows[0].text()).toContain('高分用户')
    expect(rows[0].text()).toContain('100')
    expect(rows[0].find('.ranking-rank').classes()).toContain('is-gold')
    expect(rows[1].text()).toContain('低分用户')
    expect(rows[1].find('.ranking-rank').classes()).toContain('is-silver')

    const appWrapper = mountDialog({ isAppList: true })
    expect(appWrapper.find('.points-ranking-mobile').exists()).toBe(true)
    expect(appWrapper.findAll('.ranking-row')).toHaveLength(2)
  })

  it('keeps the full summary cards and tags/note before the ranking on desktop', () => {
    const wrapper = mountDialog()

    expect(wrapper.findAll('.stock-summary-card')).toHaveLength(4)
    expect(wrapper.text()).toContain('program_id')
    expect(wrapper.text()).toContain('标签数量')
    expect(wrapper.text()).toContain('最高用户积分')
    expect(sectionOrder(wrapper)).toEqual(['detail-tag-card', 'detail-note-card', 'stock-table-panel'])
  })

  it('trims the summary cards and moves the tags bar after the ranking on mobile', () => {
    setViewportWidth(390)
    const wrapper = mountDialog()

    expect(wrapper.find('.detail-dialog-body-mobile').exists()).toBe(true)
    expect(wrapper.findAll('.stock-summary-card')).toHaveLength(1)
    expect(wrapper.get('.stock-summary-card').text()).toContain('最近更新')
    expect(wrapper.find('.detail-id-value').exists()).toBe(false)
    expect(wrapper.text()).not.toContain('program_id')
    expect(wrapper.text()).not.toContain('标签数量')
    expect(wrapper.text()).not.toContain('最高用户积分')

    // 手机端顺序：备注 → 积分排行榜 → 标签
    expect(sectionOrder(wrapper)).toEqual(['detail-note-card', 'stock-table-panel', 'detail-tag-card'])
    expect(wrapper.get('.detail-tag-row').text()).toContain('积分')
    expect(wrapper.get('.detail-note-text').text()).toBe('详情备注')
  })

  it('hides the stock footer action when the caller disables it', () => {
    const wrapper = mountDialog({ showStockAction: false })

    expect(wrapper.find('button[type="primary"]').exists()).toBe(false)
    expect(wrapper.findAll('button').some((button) => button.text() === '关闭')).toBe(true)
  })

  it('shows loading semantics and handles close/model update events', async () => {
    const wrapper = mountDialog({ loading: true })

    const loading = wrapper.get('.stock-loading')
    expect(loading.attributes('role')).toBe('status')
    expect(loading.attributes('aria-live')).toBe('polite')
    expect(loading.attributes('aria-busy')).toBe('true')
    expect(wrapper.find('.stock-summary-grid').exists()).toBe(false)

    await wrapper.get('.dialog-stub-update').trigger('click')
    expect(wrapper.emitted('update:modelValue')).toEqual([[false]])
  })

  it('closes before forwarding stock navigation and hides it when stock is unavailable', async () => {
    const wrapper = mountDialog()

    await wrapper.get('button[type="primary"]').trigger('click')
    expect(wrapper.emitted('update:modelValue')).toEqual([[false]])
    expect(wrapper.emitted('open-stock')).toEqual([[detailData]])

    const noStockWrapper = mountDialog({ detailData: { ...detailData, has_stock: false, ranking: [] } })
    expect(noStockWrapper.find('button[type="primary"]').exists()).toBe(false)
    expect(noStockWrapper.get('.empty-stub').text()).toBe('暂无积分排行数据')
  })
})
