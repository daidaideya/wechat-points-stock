/* eslint-disable vue/one-component-per-file -- the test uses isolated Element Plus stubs. */

import { defineComponent, h } from 'vue'
import { mount } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import ProgramDetailDataSections from './ProgramDetailDataSections.vue'

function setViewportWidth(width) {
  Object.defineProperty(window, 'innerWidth', {
    configurable: true,
    value: width,
  })
}

const ElementTableStub = defineComponent({
  props: {
    data: {
      type: Array,
      default: () => [],
    },
  },
  setup(props, { slots }) {
    return () => h('div', { class: 'table-stub', 'data-row-count': String(props.data.length) }, slots.default?.())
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
    return () => h('span', attrs, slots.default?.())
  },
})

function mountSections() {
  return mount(ProgramDetailDataSections, {
    props: {
      detail: {
        ranking: [{ nickname: '用户一', report_time: '2026-09-19T10:20:00+08:00' }],
      },
      stock: {
        max_user_points: 999,
        max_user_cash: 12.5,
        products: [{ product_name: '礼品', points: 300, cash: 9.9, stock: 2 }],
      },
      formatDate: (value) => `格式化:${value}`,
    },
    global: {
      stubs: {
        ElTable: ElementTableStub,
        ElTableColumn: ElementTableColumnStub,
        ElTag: passthroughStub,
      },
    },
  })
}

describe('ProgramDetailDataSections', () => {
  beforeEach(() => {
    setViewportWidth(1200)
  })

  afterEach(() => {
    setViewportWidth(1200)
  })

  it('renders ranking and stock sections with their current data', () => {
    const wrapper = mountSections()

    expect(wrapper.findAll('.detail-section-card')).toHaveLength(2)
    expect(wrapper.text()).toContain('积分排行榜')
    expect(wrapper.text()).toContain('库存详情')
    expect(wrapper.text()).toContain('999')
    expect(wrapper.text()).toContain('¥12.5')
    expect(wrapper.findAll('.table-stub')[0].attributes('data-row-count')).toBe('1')
    expect(wrapper.findAll('.table-stub')[1].attributes('data-row-count')).toBe('1')
  })

  it('keeps empty ranking and stock data renderable', () => {
    const wrapper = mount(ProgramDetailDataSections, {
      props: {
        detail: null,
        stock: null,
        formatDate: () => '暂无',
      },
      global: {
        stubs: {
          ElTable: ElementTableStub,
          ElTableColumn: ElementTableColumnStub,
          ElTag: passthroughStub,
        },
      },
    })

    expect(wrapper.findAll('.detail-section-card')).toHaveLength(2)
    expect(wrapper.findAll('.table-stub')[0].attributes('data-row-count')).toBe('0')
    expect(wrapper.findAll('.table-stub')[1].attributes('data-row-count')).toBe('0')
    expect(wrapper.findAll('.stock-highlight-card')).toHaveLength(1)
  })

  it('keeps the full ranking columns on desktop', () => {
    const wrapper = mountSections()
    const rankingColumns = wrapper.findAll('.table-stub')[0].findAll('.column-stub')
    expect(rankingColumns.map((column) => column.text())).toEqual(['#', '昵称', '微信号', '设备', '积分', '更新时间'])
  })

  it('renders the mobile ranking as a ranked list', () => {
    setViewportWidth(390)
    const wrapper = mountSections()

    const ranking = wrapper.get('.points-ranking-mobile')
    expect(ranking.find('.table-stub').exists()).toBe(false)
    const rows = ranking.findAll('.ranking-row')
    expect(rows).toHaveLength(1)
    expect(rows[0].text()).toContain('用户一')
    expect(rows[0].find('.ranking-rank').classes()).toContain('is-gold')
  })
})
