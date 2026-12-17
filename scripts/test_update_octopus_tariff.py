import importlib.util, sys
spec=importlib.util.spec_from_file_location("u",__file__.replace("test_update_octopus_tariff.py","update-octopus-tariff.py"))
u=importlib.util.module_from_spec(spec); spec.loader.exec_module(u)
fuel="2027年1月分の燃料費調整単価（税込） 北海道電力エリア 6.03 円/kWh 東北電力エリア 6.85 円/kWh 東京電力エリア 8.44 円/kWh 中部電力エリア 5.89 円/kWh 東京電力エリア 105,096円/kl"
assert u.parse_fuel_adjustment(fuel)==8.44
menu="電気料金メニュー定義書【グリーンオクトパス 2026-10（東京電力エリア）】 2026 年 10 月 1 日実施 契約電流 30 アンペア 36.90 円 120 キロワット時までの 1 キロワット時につき 19.95 円 120 キロワット時をこえ 300 キロワット時までの１キロワット時につき 25.15 円 300 キロワット時をこえる 1 キロワット時につき 28.54 円"
plan=u.parse_menu_definition(menu,"2026-10")
assert plan=={"name":"グリーンオクトパス 2026-10","effectiveFrom":"2026-10-01","basicYenPerDay30A":36.9,"tier1LimitKwh":120,"tier2LimitKwh":300,"tier1YenPerKwh":19.95,"tier2YenPerKwh":25.15,"tier3YenPerKwh":28.54}, plan
levy_html="<h2>2026年度(2026年5月分から2027年4月分)</h2> 低圧供給 最初の11kWhまで 45.98 上記をこえる1kWhにつき 4.18 上記以外 1kWhにつき 4.18"
assert u.parse_renewable_levy(levy_html)=={"2026":4.18}
sub_html="2026年12月使用(2027年1月検針)分 電気 都市ガス 低圧(従量制) 低圧(定額制) 高圧 1.0円/kWh 値引き単価表をご確認ください 0.5円/kWh 4.0円/m3 2027年1月使用(2027年2月検針)分、2027年2月使用(2027年3月検針)分 電気 都市ガス 低圧(従量制) 低圧(定額制) 高圧 4.5円/kWh"
assert u.parse_government_subsidy(sub_html)=={"2027-01":1.0,"2027-02":4.5,"2027-03":4.5}, u.parse_government_subsidy(sub_html)
print("parser fixtures OK")
