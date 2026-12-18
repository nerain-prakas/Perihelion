//! Validate a compiler draft with the same engine used by the contract.
use perihelion_engine::{replay, Compare, Condition, Envelope, Rule, Strategy, Value};
use serde_json::Value as Json;
use std::io::{self, Read};

fn number(v: &Json, key: &str) -> Result<u32, &'static str> {
    v.get(key)
        .and_then(Json::as_u64)
        .and_then(|n| u32::try_from(n).ok())
        .ok_or("invalid integer")
}
fn operand(v: &Json) -> Result<Value, &'static str> {
    let fields = v.as_object().ok_or("invalid operand")?;
    if let Some(n) = v.get("const").and_then(Json::as_i64) {
        if fields.len() != 1 {
            return Err("invalid constant fields");
        }
        if !(-1_000_000_000..=1_000_000_000).contains(&n) {
            return Err("constant out of range");
        }
        return Ok(Value::Constant(i128::from(n)));
    }
    let name = v
        .get("ind")
        .and_then(Json::as_str)
        .ok_or("invalid operand")?;
    Ok(match name {
        "price" if fields.len() == 1 => Value::Price,
        "position" if fields.len() == 1 => Value::Position,
        "sma" | "ret" | "high" | "low" => {
            if fields.len() != 2 {
                return Err("invalid indicator fields");
            }
            let n = u8::try_from(number(v, "n")?).map_err(|_| "invalid window")?;
            match name {
                "sma" => Value::Sma(n),
                "ret" => Value::Return(n),
                "high" => Value::High(n),
                _ => Value::Low(n),
            }
        }
        _ => return Err("unknown indicator"),
    })
}
fn condition(v: &Json, depth: u8) -> Result<Condition, &'static str> {
    if depth > 3 {
        return Err("condition too deep");
    }
    let object = v.as_object().ok_or("invalid condition")?;
    if object.len() != 1 {
        return Err("condition must have one operator");
    }
    let (op, args) = object.iter().next().unwrap();
    let args = args
        .as_array()
        .filter(|a| a.len() == 2)
        .ok_or("operator needs two operands")?;
    Ok(match op.as_str() {
        "and" => Condition::And(
            Box::new(condition(&args[0], depth + 1)?),
            Box::new(condition(&args[1], depth + 1)?),
        ),
        "or" => Condition::Or(
            Box::new(condition(&args[0], depth + 1)?),
            Box::new(condition(&args[1], depth + 1)?),
        ),
        "lt" | "le" | "gt" | "ge" => Condition::Compare(
            match op.as_str() {
                "lt" => Compare::Lt,
                "le" => Compare::Le,
                "gt" => Compare::Gt,
                _ => Compare::Ge,
            },
            operand(&args[0])?,
            operand(&args[1])?,
        ),
        _ => return Err("unknown operator"),
    })
}
fn validate(v: &Json) -> Result<Strategy, &'static str> {
    let fields = v.as_object().ok_or("invalid strategy")?;
    if fields.len() != 6
        || fields.keys().any(|k| {
            ![
                "version",
                "fee_bps",
                "min_trade_bps",
                "cooldown_ticks",
                "rules",
                "default",
            ]
            .contains(&k.as_str())
        })
    {
        return Err("invalid strategy fields");
    }
    if number(v, "version")? != 0 || v.get("default").and_then(Json::as_str) != Some("hold") {
        return Err("invalid version or default");
    }
    let rules = v
        .get("rules")
        .and_then(Json::as_array)
        .ok_or("invalid rules")?;
    if rules.len() > 4 {
        return Err("too many rules");
    }
    let mut converted = Vec::new();
    for rule in rules {
        if rule
            .as_object()
            .is_none_or(|o| o.len() != 2 || !o.contains_key("when") || !o.contains_key("target"))
        {
            return Err("invalid rule fields");
        }
        converted.push(Rule {
            when: condition(rule.get("when").ok_or("missing condition")?, 0)?,
            target: number(rule, "target")?,
        });
    }
    let strategy = Strategy {
        fee_bps: number(v, "fee_bps")?,
        min_trade_bps: number(v, "min_trade_bps")?,
        cooldown_ticks: number(v, "cooldown_ticks")?,
        rules: converted,
    };
    replay(
        &strategy,
        &Envelope {
            path_len: 24,
            step_cap: 1,
            drift_bps: 200,
        },
        &[10000; 20],
        &[],
    )
    .map_err(|_| "engine rejected strategy")?;
    Ok(strategy)
}
fn main() {
    let mut input = String::new();
    if io::stdin().take(65537).read_to_string(&mut input).is_err() || input.len() > 65536 {
        eprintln!("input too large or unreadable");
        std::process::exit(1);
    }
    let result = serde_json::from_str::<Json>(&input)
        .map_err(|_| "invalid JSON")
        .and_then(|v| {
            if let Some(draft) = v.get("strategy") {
                let strategy = validate(draft)?;
                let path = v.get("path").and_then(Json::as_array).ok_or("invalid path")?
                    .iter().map(|x| x.as_i64().and_then(|n| i32::try_from(n).ok()).ok_or("invalid path"))
                    .collect::<Result<Vec<_>, _>>()?;
                if path.len() != 24 { return Err("path must contain 24 steps"); }
                let warmup = v.get("warmup").and_then(Json::as_array).filter(|ticks| ticks.len() == 20)
                    .ok_or("expected 20 warmup ticks")?
                    .iter().map(|tick| tick.as_i64().map(i128::from).ok_or("invalid warmup price"))
                    .collect::<Result<Vec<_>, _>>()?;
                let result = replay(&strategy, &Envelope {path_len:24, step_cap:200, drift_bps:200}, &warmup, &path)
                    .map_err(|_| "replay rejected path")?;
                let trace: Vec<_> = result.trace.iter().map(|t| serde_json::json!({"price":t.price.to_string(),"equity":t.equity.to_string(),"position":t.position,"fees":t.fees.to_string(),"drawdown_bps":t.drawdown_bps,"matched_rule":t.matched_rule})).collect();
                println!("{}", serde_json::json!({"trace":trace,"max_drawdown_bps":result.max_drawdown_bps}));
            } else { validate(&v)?; println!("valid"); }
            Ok(())
        });
    if let Err(error) = result {
        eprintln!("{error}");
        std::process::exit(1)
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;
    #[test]
    fn validates_compiler_draft_with_engine() {
        let draft = json!({"version":0,"fee_bps":30,"min_trade_bps":500,"cooldown_ticks":0,"rules":[{"when":{"gt":[{"ind":"ret","n":3},{"const":50}]},"target":10000}],"default":"hold"});
        assert!(validate(&draft).is_ok());
        let mut invalid = draft.clone();
        invalid["rules"][0]["when"]["gt"][0]["n"] = json!(0);
        assert!(validate(&invalid).is_err());
        let mut invalid = draft;
        invalid["rules"][0]["target"] = json!(10001);
        assert!(validate(&invalid).is_err());
    }
}
