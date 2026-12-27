# /// script
# [tool.marimo.runtime]
# auto_instantiate = true
# ///
import marimo

__generated_with = "0.26.0"
app = marimo.App()

with app.setup:
    import marimo as mo


@app.cell
def manual_name():
    pass
    return


@app.cell
def _():
    pass
    return


@app.cell
def _():
    pass
    return


if __name__ == "__main__":
    app.run()
