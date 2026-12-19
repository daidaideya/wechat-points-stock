/* eslint-disable vue/one-component-per-file -- the test uses isolated Element Plus stubs. */

import { defineComponent, h } from 'vue'
import { mount } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import ProgramStockTable from './ProgramStockTable.vue'

function setViewportWidth(width) {
  Object.defineProperty(window, 'innerWidth', {
    configurable: true,
    value: width,
  })
}

const ElementTableStub = defineComponent({
  name: 'ElTable',
  props: {
    data: { type: Array, default: () => [] },
    rowClassName: { type: Function, default: undefined },
  },
  setup(props, { slots }) {
    return () =>
      h('div', { class: 'table-stub' }, [
        h('span', { class: 'table-row-count' }, String(props.data.length)),
        slots.default?.(),
      ])
  },
})

const passthroughStub = defineComponent({
  inheritAttrs: false,
  setup(_, { attrs, slots }) {
    return () => h('span', attrs, slots.default?.())
  },
})

const ElementTableColumnStub = defineComponent({
  setup() {
    return () => null
  },
})

const ElementEmptyStub = defineComponent({
  props: { description: { type: String, default: '' } },
  setup(props) {
    return () => h('div', { class: 'empty-stub' }, props.description)
  },
})

const products = [{ product_id: 'product-1', product_name: '示例商品', points: 100, stock: 2 }]

function mountTable(props = {}) {
  return mount(ProgramStockTable, {
    props: {
      sortedStockProducts: products,
      stockMaxUserPoints: 1000,
      stockMaxUserCash: 12.5,
      formatMoney: (value) => `金额:${value}`,
      formatProductPrice: (product) => `价格:${product.product_name}`,
      isProductRedeemable: (product) => product.product_id !== 'locked-product',
      getRedeemBlockedLabel: () => '积分不足',
      formatPointsGap: (product) => `差额:${product.points}`,
      stockRowClassName: ({ row }) => (row.product_id === 'locked-product' ? 'stock-row-locked' : 'stock-row-test'),
      ...props,
    },
    global: {
      stubs: {
        ElEmpty: ElementEmptyStub,
        ElImage: passthroughStub,
        ElTable: ElementTableStub,
        ElTableColumn: ElementTableColumnStub,
        ElTag: passthroughStub,
      },
    },
  })
}

describe('ProgramStockTable', () => {
  beforeEach(() => {
    setViewportWidth(1200)
  })

  afterEach(() => {
    setViewportWidth(1200)
  })

  it('passes the sorted products and row-class callback to the table', () => {
    const wrapper = mountTable()
    const table = wrapper.findComponent(ElementTableStub)

    expect(wrapper.get('.stock-section-hint').text()).toContain('最高积分 1000 / 现金 ¥金额:12.5')
    expect(table.props('data')).toEqual(products)
    expect(table.props('rowClassName')).toEqual(expect.any(Function))
    expect(wrapper.get('.table-row-count').text()).toBe('1')
  })

  it('keeps the table shell available when there are no products', () => {
    const wrapper = mountTable({ sortedStockProducts: [] })

    expect(wrapper.get('.stock-table-panel').exists()).toBe(true)
    expect(wrapper.findComponent(ElementTableStub).props('data')).toEqual([])
  })

  it('renders product cards instead of a table on a mobile viewport', () => {
    setViewportWidth(390)
    const wrapper = mountTable({
      sortedStockProducts: [
        {
          product_id: 'redeemable-product',
          product_name: '可兑换商品',
          points: 100,
          cash: 3.5,
          stock: 8,
          image_url: 'https://example.com/a.jpg',
        },
        { product_id: 'locked-product', product_name: '不可兑换商品', points: 900, stock: 0 },
      ],
    })

    expect(wrapper.findComponent(ElementTableStub).exists()).toBe(false)
    expect(wrapper.find('.table-stub').exists()).toBe(false)

    const cards = wrapper.findAll('.stock-product-card')
    expect(cards).toHaveLength(2)

    const redeemable = cards[0]
    expect(redeemable.classes()).toContain('stock-row-test')
    expect(redeemable.get('.stock-product-name').text()).toBe('可兑换商品')
    expect(redeemable.get('.stock-product-tag.is-redeemable').text()).toBe('可兑换')
    expect(redeemable.get('.stock-product-tag.is-stock').text()).toBe('库存 8')
    expect(redeemable.get('.stock-product-price').text()).toBe('价格:可兑换商品')
    expect(redeemable.get('.stock-product-gap.is-ok').text()).toBe('差额:100')
    expect(redeemable.find('.stock-product-thumb').exists()).toBe(true)

    const locked = cards[1]
    expect(locked.classes()).toContain('stock-row-locked')
    expect(locked.get('.stock-product-tag.is-blocked').text()).toBe('积分不足')
    expect(locked.get('.stock-product-tag.is-out').text()).toBe('库存 0')
    expect(locked.get('.stock-product-gap.is-short').text()).toBe('差额:900')
    expect(locked.get('.stock-product-thumb-empty').text()).toBe('无图')
  })

  it('shows an empty hint when the mobile product list is empty', () => {
    setViewportWidth(390)
    const wrapper = mountTable({ sortedStockProducts: [] })

    expect(wrapper.findAll('.stock-product-card')).toHaveLength(0)
    expect(wrapper.get('.empty-stub').text()).toBe('暂无在架商品')
  })
})
