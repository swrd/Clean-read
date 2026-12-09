# 5 个救命级的 Git 命令：误删分支、错误提交都不怕

作者：码农老王 · 2026-08-18 09:30 · 阅读 48219 · 分类：工具

每个用 Git 的人都有过手抖的瞬间：`git reset --hard` 敲下去的半秒后想起里面还有没提交的代码，或者把还没合并的分支 `git branch -D` 掉了。好消息是：在 Git 里，几乎没有什么操作是真正"找不回来"的。下面这 5 个命令，建议背下来。

## 1. commit 错了想撤回：git reset --soft

提交信息写错、漏加了文件，只想撤销这次提交、保留修改：

```bash
git reset --soft HEAD~1   # 撤销上一次提交，改动全部回到暂存区
```

> 记住口诀：--soft 留改动，--mixed 清暂存，--hard 全清空（慎用！）。

## 2. 误删了分支：git reflog 找回

分支删了不要慌，`reflog` 里记录着 HEAD 的每一次移动：

```bash
git reflog
# 3f2a1c4 (HEAD -> main) HEAD@{0}: reset: moving to HEAD~1
# 9d8e7f6 HEAD@{1}: commit: 修复登录超时的边界情况   ← 要找的提交

git branch recovered 9d8e7f6   # 以该提交为起点重建分支
```

## 3. 把当前改动"存档"去救火：git stash

线上炸了要立刻切分支修 bug，但手上的活写了一半：

```bash
git stash push -m "正在做的导出功能"
git checkout hotfix/login-500
# ……修完 bug 回来……
git checkout feature/export
git stash pop   # 改动原样回到工作区
```

## 4. 挑选性合并：git cherry-pick

只想把某个分支上的一个提交带过来，不必合并整个分支：

```bash
git cherry-pick 9d8e7f6   # 把指定提交应用到当前分支
```

## 5. 终极后悔药：git revert

已经推送到远端的提交，不要用 reset 回退（会改写历史），用 revert 生成一个"反向提交"：

```bash
git revert HEAD   # 安全地撤销最近一次提交，可正常推送
```

## 小结

- 没推送的提交出问题：`reset` 系列
- 已推送的提交出问题：`revert`
- 什么都没了：先 `reflog`，Git 几乎从不真正丢数据

建议把本文加入书签——你总会用上其中一条的。
