/* eslint-disable vue/one-component-per-file -- the test uses isolated Element Plus stubs. */

import { defineComponent, h } from 'vue'
import { mount } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import PointsRanking from './PointsRanking.vue'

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

const ranking = [
  {
    nickname: '低分用户',
    wechat_id: 'wx-low',
    device: 'iPhone',
    points: 10,
    cash: 1,
    report_time: '2026-09-19T10:20:00+08:00',
  },
  {
    nickname: '高分用户',
    wechat_id: 'wx-high',
    device: 'Pixel 8',
    points: 100,
    cash: 2,
    report_time: '2026-09-19T10:21:00+08:00',
  },
  {
    nickname: '中分用户',
    wechat_id: 'wx-mid',
    device: '小米',
    points: 50,
    cash: 0,
    report_time: '2026-09-19T10:22:00+08:00',
  },
]

function mountRanking(props = {}) {
  return mount(PointsRanking, {
    props: {
      ranking,
      formatDate: (value) => `格式化:${value}`,
      ...props,
    },
    global: {
      stubs: {
        ElTable: ElementTableStub,
        ElTableColumn: ElementTableColumnStub,
      },
    },
  })
}

function columnLabels(wrapper) {
  return wrapper.findAll('.column-stub').map((column) => column.text())
}

describe('PointsRanking', () => {
  beforeEach(() => {
    setViewportWidth(1200)
  })

  afterEach(() => {
    setViewportWidth(1200)
  })

  it('renders the desktop table columns for mini programs and apps', () => {
    const wrapper = mountRanking()
    expect(wrapper.find('.table-stub').attributes('data-row-count')).toBe('3')
    expect(columnLabels(wrapper)).toEqual(['#', '昵称', '微信号', '设备', '积分', '现金', '更新时间'])

    const appWrapper = mountRanking({ isAppList: true })
    expect(columnLabels(appWrapper)).toEqual(['#', '昵称', '手机号', '微信号', '设备', '积分', '现金', '更新时间'])

    const sectionWrapper = mountRanking({ showCash: false })
    expect(columnLabels(sectionWrapper)).toEqual(['#', '昵称', '微信号', '设备', '积分', '更新时间'])
  })

  it('renders a ranked list on mobile sorted by points with top-3 badges', () => {
    setViewportWidth(390)
    const wrapper = mountRanking()

    expect(wrapper.find('.points-ranking-mobile').exists()).toBe(true)
    expect(wrapper.find('.table-stub').exists()).toBe(false)

    const rows = wrapper.findAll('.ranking-row')
    expect(rows).toHaveLength(3)
    expect(rows.map((row) => row.find('.ranking-name').text())).toEqual(['高分用户', '中分用户', '低分用户'])
    expect(rows.map((row) => row.find('.ranking-device').text())).toEqual(['Pixel 8', '小米', 'iPhone'])
    expect(rows.map((row) => row.find('.ranking-points strong').text())).toEqual(['100', '50', '10'])

    // 前三名徽标：金 / 银 / 铜
    expect(rows[0].find('.ranking-rank').classes()).toEqual(expect.arrayContaining(['is-gold']))
    expect(rows[1].find('.ranking-rank').classes()).toEqual(expect.arrayContaining(['is-silver']))
    expect(rows[2].find('.ranking-rank').classes()).toEqual(expect.arrayContaining(['is-bronze']))
    expect(rows.every((row) => row.classes().includes('is-top'))).toBe(true)

    // 头像取昵称首字
    expect(rows[0].find('.ranking-avatar').text()).toBe('高')
  })

  it('scales the progress bar by the highest points', () => {
    setViewportWidth(390)
    const wrapper = mountRanking()

    const bars = wrapper.findAll('.ranking-bar span')
    expect(bars.map((bar) => bar.attributes('style'))).toEqual([
      expect.stringContaining('width: 100%'),
      expect.stringContaining('width: 50%'),
      expect.stringContaining('width: 10%'),
    ])
  })

  it('falls back to placeholders and zero-width bars for empty values', () => {
    setViewportWidth(390)
    const wrapper = mountRanking({
      ranking: [{ nickname: '', wechat_id: 'wx-empty', device: null, points: 0, cash: null }],
    })

    const row = wrapper.get('.ranking-row')
    expect(row.get('.ranking-name').text()).toBe('未命名')
    expect(row.get('.ranking-device').text()).toBe('未填写设备')
    expect(row.get('.ranking-points strong').text()).toBe('0')
    expect(row.get('.ranking-bar span').attributes('style')).toContain('width: 0%')
    expect(row.classes()).toContain('is-top')
    expect(row.find('.ranking-rank').classes()).toContain('is-gold')
  })
})
